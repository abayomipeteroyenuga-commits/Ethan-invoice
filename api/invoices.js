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

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  try {
    if (req.method === "GET" && req.query.health === "1") {
      await db().query("SELECT 1");
      return send(res, 200, { ok: true, service: "ETHAN INVOICE" });
    }
    requireKey(req);
    const pool = db();

    if (req.method === "GET") {
      const [invoices, customers] = await Promise.all([
        pool.query(`SELECT i.*, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone
                    FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id
                    ORDER BY i.created_at DESC LIMIT 500`),
        pool.query("SELECT * FROM customers ORDER BY name ASC")
      ]);
      return send(res, 200, { ok: true, invoices: invoices.rows, customers: customers.rows });
    }

    if (req.method !== "POST") return send(res, 405, { ok: false, message: "Method not allowed." });
    const body = req.body || {};

    if (body.action === "create_customer") {
      const name = String(body.name || "").trim().slice(0, 160);
      if (!name) bad("Customer name is required.");
      const result = await pool.query(
        `INSERT INTO customers(name,email,phone,address) VALUES($1,$2,$3,$4) RETURNING *`,
        [name, String(body.email || "").slice(0,180) || null, String(body.phone || "").slice(0,50) || null, String(body.address || "").slice(0,500) || null]
      );
      return send(res, 201, { ok: true, customer: result.rows[0] });
    }

    if (body.action === "create_invoice") {
      const customerId = String(body.customerId || "");
      const customer = await pool.query("SELECT id FROM customers WHERE id=$1", [customerId]);
      if (!customer.rowCount) bad("Choose a valid customer.");
      if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) bad("Add at least one invoice item.");
      const items = body.items.map((x, i) => {
        const description = String(x.description || "").trim().slice(0,180);
        const quantity = Number(x.quantity);
        if (!description || !Number.isFinite(quantity) || quantity <= 0) bad(`Check invoice item ${i+1}.`);
        const unitPrice = money(x.unitPrice, "Unit price");
        return { description, quantity, unitPrice, lineTotal: money(quantity * unitPrice, "Line total") };
      });
      const subtotal = money(items.reduce((s,x)=>s+x.lineTotal,0), "Subtotal");
      const discount = money(body.discount || 0, "Discount");
      const tax = money(body.tax || 0, "Tax");
      if (discount > subtotal) bad("Discount cannot exceed subtotal.");
      const total = money(subtotal - discount + tax, "Total");
      const issueDate = body.issueDate || new Date().toISOString().slice(0,10);
      const dueDate = body.dueDate || null;
      const invoiceNumber = "EIN-" + new Date().toISOString().slice(0,10).replaceAll("-","") + "-" + randomBytes(3).toString("hex").toUpperCase();
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const inserted = await client.query(
          `INSERT INTO invoices(invoice_number,customer_id,issue_date,due_date,currency,subtotal,discount_amount,tax_amount,total_amount,notes)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
          [invoiceNumber, customerId, issueDate, dueDate, String(body.currency || process.env.DEFAULT_CURRENCY || "NGN").slice(0,8), subtotal, discount, tax, total, String(body.notes || "").slice(0,2000) || null]
        );
        for (const item of items) await client.query(
          "INSERT INTO invoice_items(invoice_id,description,quantity,unit_price,line_total) VALUES($1,$2,$3,$4,$5)",
          [inserted.rows[0].id,item.description,item.quantity,item.unitPrice,item.lineTotal]
        );
        await client.query("COMMIT");
        return send(res, 201, { ok: true, invoice: inserted.rows[0] });
      } catch (e) { await client.query("ROLLBACK"); throw e; }
      finally { client.release(); }
    }

    if (body.action === "invoice_detail") {
      const [inv, items, payments] = await Promise.all([
        pool.query("SELECT i.*,c.name AS customer_name,c.email AS customer_email,c.phone AS customer_phone,c.address AS customer_address FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id WHERE i.id=$1", [body.id]),
        pool.query("SELECT * FROM invoice_items WHERE invoice_id=$1 ORDER BY id", [body.id]),
        pool.query("SELECT * FROM invoice_payments WHERE invoice_id=$1 ORDER BY received_at DESC", [body.id])
      ]);
      if (!inv.rowCount) bad("Invoice not found.", 404);
      return send(res, 200, { ok: true, invoice: inv.rows[0], items: items.rows, payments: payments.rows });
    }

    if (body.action === "record_payment") {
      const amount = money(body.amount, "Payment amount", 0.01);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const found = await client.query("SELECT * FROM invoices WHERE id=$1 FOR UPDATE", [body.invoiceId]);
        if (!found.rowCount) bad("Invoice not found.", 404);
        const invoice = found.rows[0];
        const balance = Number(invoice.total_amount) - Number(invoice.amount_paid);
        if (amount > balance + 0.001) bad("Payment exceeds the outstanding balance.");
        const paid = Math.round((Number(invoice.amount_paid) + amount) * 100) / 100;
        const status = paid >= Number(invoice.total_amount) ? "paid" : "partial";
        await client.query("UPDATE invoices SET amount_paid=$1,status=$2,updated_at=now() WHERE id=$3", [paid,status,body.invoiceId]);
        const payment = await client.query(
          "INSERT INTO invoice_payments(invoice_id,amount,payment_method,reference,notes) VALUES($1,$2,$3,$4,$5) RETURNING *",
          [body.invoiceId,amount,String(body.method||"transfer").slice(0,40),String(body.reference||"").slice(0,120)||null,String(body.notes||"").slice(0,1000)||null]
        );
        await client.query("COMMIT");
        return send(res, 200, { ok: true, payment: payment.rows[0] });
      } catch(e) { await client.query("ROLLBACK"); throw e; }
      finally { client.release(); }
    }

    if (body.action === "delete_invoice") {
      await pool.query("DELETE FROM invoices WHERE id=$1", [body.id]);
      return send(res, 200, { ok: true });
    }
    bad("Unknown action.");
  } catch (error) {
    console.error("ETHAN INVOICE API:", error);
    return send(res, error.status || 500, { ok: false, message: error.status ? error.message : "The invoice service could not complete the request." });
  }
}
