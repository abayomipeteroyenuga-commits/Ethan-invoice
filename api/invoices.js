import { db, send, requireKey } from "./_db.js";
import { randomBytes } from "node:crypto";

const money = (v, label, min = 0) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min) {
    const e = new Error(`${label} must be a valid amount.`); e.status = 400; throw e;
  }
  return Math.round((n + Number.EPSILON) * 100) / 100;
};
const bad = (message, status = 400) => { const e = new Error(message); e.status = status; throw e; };

async function workspace(pool) {
  const email = "invoice-workspace@ethandigitals.org";
  let u = await pool.query("SELECT id FROM app_users WHERE lower(email)=lower($1) LIMIT 1", [email]);
  let userId = u.rows[0]?.id;
  if (!userId) {
    const created = await pool.query(
      "INSERT INTO app_users(email,name,password_hash,status) VALUES($1,$2,$3,'active') RETURNING id",
      [email, "ETHAN INVOICE Workspace", "disabled:shared-key-only"]
    );
    userId = created.rows[0].id;
  }
  let b = await pool.query("SELECT id FROM businesses WHERE name=$1 LIMIT 1", ["ETHAN DIGITALS - Invoice Workspace"]);
  let businessId = b.rows[0]?.id;
  if (!businessId) {
    const created = await pool.query(
      "INSERT INTO businesses(name,industry,currency,timezone,status,created_by) VALUES($1,$2,'NGN','Africa/Lagos','active',$3) RETURNING id",
      ["ETHAN DIGITALS - Invoice Workspace", "Business invoicing", userId]
    );
    businessId = created.rows[0].id;
  }
  await pool.query(
    "INSERT INTO business_members(business_id,user_id,role,status) VALUES($1,$2,'owner','active') ON CONFLICT(business_id,user_id) DO NOTHING",
    [businessId,userId]
  );
  return { businessId, userId };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  try {
    const pool = db();
    if (req.method === "GET" && req.query.health === "1") {
      await pool.query("SELECT 1");
      return send(res, 200, { ok: true, service: "ETHAN INVOICE", database: "connected" });
    }
    requireKey(req);
    const { businessId, userId } = await workspace(pool);

    if (req.method === "GET") {
      const [invoices, customers] = await Promise.all([
        pool.query(`SELECT i.*, b.currency, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone
                    FROM invoices i
                    JOIN businesses b ON b.id=i.business_id
                    LEFT JOIN customers c ON c.id=i.customer_id AND c.business_id=i.business_id
                    WHERE i.business_id=$1 ORDER BY i.created_at DESC LIMIT 500`, [businessId]),
        pool.query("SELECT * FROM customers WHERE business_id=$1 ORDER BY name ASC", [businessId])
      ]);
      return send(res, 200, { ok: true, invoices: invoices.rows, customers: customers.rows });
    }

    if (req.method !== "POST") return send(res, 405, { ok: false, message: "Method not allowed." });
    const body = req.body || {};

    if (body.action === "create_customer") {
      const name = String(body.name || "").trim().slice(0, 160);
      if (!name) bad("Customer name is required.");
      const result = await pool.query(
        `INSERT INTO customers(business_id,name,email,phone,address)
         VALUES($1,$2,$3,$4,$5) RETURNING *`,
        [businessId,name,String(body.email||"").slice(0,180)||null,String(body.phone||"").slice(0,50)||null,String(body.address||"").slice(0,500)||null]
      );
      return send(res, 201, { ok: true, customer: result.rows[0] });
    }

    if (body.action === "create_invoice") {
      const customerId = String(body.customerId || "");
      const customer = await pool.query("SELECT id FROM customers WHERE id=$1 AND business_id=$2", [customerId,businessId]);
      if (!customer.rowCount) bad("Choose a valid customer.");
      if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) bad("Add at least one invoice item.");
      const items = body.items.map((x,i) => {
        const description=String(x.description||"").trim().slice(0,180), quantity=Number(x.quantity);
        if(!description||!Number.isFinite(quantity)||quantity<=0) bad(`Check invoice item ${i+1}.`);
        const unitPrice=money(x.unitPrice,"Unit price");
        return {description,quantity,unitPrice,lineTotal:money(quantity*unitPrice,"Line total")};
      });
      const subtotal=money(items.reduce((s,x)=>s+x.lineTotal,0),"Subtotal");
      const discount=money(body.discount||0,"Discount"), tax=money(body.tax||0,"Tax");
      if(discount>subtotal) bad("Discount cannot exceed subtotal.");
      const total=money(subtotal-discount+tax,"Total");
      const issueDate=body.issueDate||new Date().toISOString().slice(0,10), dueDate=body.dueDate||null;
      const invoiceNumber="EIN-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+randomBytes(3).toString("hex").toUpperCase();
      const client=await pool.connect();
      try {
        await client.query("BEGIN");
        const inserted=await client.query(
          `INSERT INTO invoices(business_id,team_id,invoice_number,customer_id,issue_date,due_date,subtotal,discount_amount,tax_amount,total_amount,amount_paid,status,notes,created_by)
           VALUES($1,$1,$2,$3,$4,$5,$6,$7,$8,$9,0,'unpaid',$10,$11) RETURNING *`,
          [businessId,invoiceNumber,customerId,issueDate,dueDate,subtotal,discount,tax,total,String(body.notes||"").slice(0,2000)||null,userId]
        );
        for(const item of items) await client.query(
          "INSERT INTO invoice_items(business_id,team_id,invoice_id,description,quantity,unit_price,line_total) VALUES($1,$1,$2,$3,$4,$5,$6)",
          [businessId,inserted.rows[0].id,item.description,item.quantity,item.unitPrice,item.lineTotal]
        );
        await client.query("COMMIT");
        return send(res,201,{ok:true,invoice:{...inserted.rows[0],currency:String(body.currency||"NGN")}});
      } catch(e) { await client.query("ROLLBACK"); throw e; }
      finally { client.release(); }
    }

    if(body.action==="invoice_detail") {
      const [inv,items,payments]=await Promise.all([
        pool.query(`SELECT i.*,b.currency,c.name AS customer_name,c.email AS customer_email,c.phone AS customer_phone,c.address AS customer_address
                    FROM invoices i JOIN businesses b ON b.id=i.business_id
                    LEFT JOIN customers c ON c.id=i.customer_id AND c.business_id=i.business_id
                    WHERE i.id=$1 AND i.business_id=$2`,[body.id,businessId]),
        pool.query("SELECT * FROM invoice_items WHERE invoice_id=$1 AND business_id=$2 ORDER BY id",[body.id,businessId]),
        pool.query("SELECT * FROM invoice_payments WHERE invoice_id=$1 AND business_id=$2 ORDER BY received_at DESC",[body.id,businessId])
      ]);
      if(!inv.rowCount) bad("Invoice not found.",404);
      return send(res,200,{ok:true,invoice:inv.rows[0],items:items.rows,payments:payments.rows});
    }

    if(body.action==="record_payment") {
      const amount=money(body.amount,"Payment amount",0.01), client=await pool.connect();
      try {
        await client.query("BEGIN");
        const found=await client.query("SELECT * FROM invoices WHERE id=$1 AND business_id=$2 FOR UPDATE",[body.invoiceId,businessId]);
        if(!found.rowCount) bad("Invoice not found.",404);
        const invoice=found.rows[0], balance=Number(invoice.total_amount)-Number(invoice.amount_paid);
        if(amount>balance+0.001) bad("Payment exceeds the outstanding balance.");
        const paid=Math.round((Number(invoice.amount_paid)+amount)*100)/100;
        const status=paid>=Number(invoice.total_amount)?"paid":"partial";
        await client.query("UPDATE invoices SET amount_paid=$1,status=$2,updated_at=now() WHERE id=$3 AND business_id=$4",[paid,status,body.invoiceId,businessId]);
        const payment=await client.query(
          "INSERT INTO invoice_payments(business_id,team_id,invoice_id,amount,payment_method,reference,notes,received_by) VALUES($1,$1,$2,$3,$4,$5,$6,$7) RETURNING *",
          [businessId,body.invoiceId,amount,String(body.method||"transfer").slice(0,40),String(body.reference||"").slice(0,120)||null,String(body.notes||"").slice(0,1000)||null,userId]
        );
        await client.query("COMMIT");
        return send(res,200,{ok:true,payment:payment.rows[0]});
      } catch(e) { await client.query("ROLLBACK"); throw e; }
      finally { client.release(); }
    }

    if(body.action==="delete_invoice") {
      const result=await pool.query("DELETE FROM invoices WHERE id=$1 AND business_id=$2",[body.id,businessId]);
      if(!result.rowCount) bad("Invoice not found.",404);
      return send(res,200,{ok:true});
    }
    bad("Unknown action.");
  } catch(error) {
    console.error("ETHAN INVOICE API:",error);
    return send(res,error.status||500,{ok:false,message:error.status?error.message:"The invoice service could not complete the request."});
  }
}
