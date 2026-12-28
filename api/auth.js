import { db, send } from "./_db.js";
import { randomBytes, createHash, scryptSync, timingSafeEqual } from "node:crypto";
const tokenHash=t=>createHash("sha256").update(t).digest("hex");
const cookie=(t,age)=>`ethan_invoice_session=${encodeURIComponent(t)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const bad=(m,s=400)=>{const e=new Error(m);e.status=s;throw e};
const passwordHash=p=>{const salt=randomBytes(16).toString("hex");return `scrypt$${salt}$${scryptSync(p,salt,64).toString("hex")}`;};
const verify=(p,stored)=>{const [scheme,salt,hash]=String(stored||"").split("$");if(scheme!=="scrypt"||!salt||!hash)return false;const a=scryptSync(p,salt,64),b=Buffer.from(hash,"hex");return a.length===b.length&&timingSafeEqual(a,b);};
const getToken=req=>{const x=String(req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith("ethan_invoice_session="));return x?decodeURIComponent(x.slice(x.indexOf("=")+1)):"";};
async function session(pool,userId,res){const t=randomBytes(32).toString("base64url");await pool.query("INSERT INTO auth_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '30 days')",[userId,tokenHash(t)]);res.setHeader("Set-Cookie",cookie(t,2592000));}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");if(req.method==="OPTIONS")return res.status(204).end();
 try{const pool=db();
  if(req.method==="GET"){const t=getToken(req);if(!t)return send(res,200,{ok:true,user:null});const q=await pool.query(`SELECT u.id,u.email,u.name,b.id AS business_id,b.name AS business_name,b.currency FROM auth_sessions s JOIN app_users u ON u.id=s.user_id LEFT JOIN business_members m ON m.user_id=u.id AND m.status='active' LEFT JOIN businesses b ON b.id=m.business_id AND b.status='active' WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active' ORDER BY m.created_at ASC LIMIT 1`,[tokenHash(t)]);return send(res,200,{ok:true,user:q.rows[0]||null});}
  if(req.method!=="POST")return send(res,405,{ok:false,message:"Method not allowed."});
  const body=req.body||{};if(body.action==="logout"){const t=getToken(req);if(t)await pool.query("DELETE FROM auth_sessions WHERE token_hash=$1",[tokenHash(t)]);res.setHeader("Set-Cookie",cookie("",0));return send(res,200,{ok:true});}
  const email=String(body.email||"").trim().toLowerCase(),password=String(body.password||"");
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))bad("Enter a valid email address.");
  if(password.length<8||password.length>128)bad("Password must contain 8 to 128 characters.");
  if(body.action==="signup"){
   const name=String(body.name||"").trim().slice(0,120),businessName=String(body.businessName||"").trim().slice(0,160),phone=String(body.phone||"").trim().slice(0,40);
   if(!name||!businessName)bad("Enter your full name and business name.");
   const client=await pool.connect();let userId,biz;
   try{await client.query("BEGIN");const u=await client.query("INSERT INTO app_users(email,name,password_hash,status) VALUES($1,$2,$3,'active') ON CONFLICT DO NOTHING RETURNING id",[email,name,passwordHash(password)]);if(!u.rowCount)bad("An account with this email already exists. Please sign in.");userId=u.rows[0].id;const b=await client.query("INSERT INTO businesses(name,phone,currency,timezone,status,created_by) VALUES($1,$2,'NGN','Africa/Lagos','active',$3) RETURNING id,name,currency",[businessName,phone||null,userId]);biz=b.rows[0];await client.query("INSERT INTO business_members(business_id,user_id,role,status) VALUES($1,$2,'owner','active')",[biz.id,userId]);await client.query("COMMIT");}
   catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
   await session(pool,userId,res);return send(res,201,{ok:true,user:{id:userId,email,name,business_id:biz.id,business_name:biz.name,currency:biz.currency}});
  }
  if(body.action==="login"){const u=await pool.query("SELECT id,email,name,password_hash,status FROM app_users WHERE lower(email)=lower($1) LIMIT 1",[email]);if(!u.rowCount||u.rows[0].status!=="active"||!verify(password,u.rows[0].password_hash))bad("Email or password is incorrect.",401);await session(pool,u.rows[0].id,res);const b=await pool.query("SELECT b.id AS business_id,b.name AS business_name,b.currency FROM business_members m JOIN businesses b ON b.id=m.business_id WHERE m.user_id=$1 AND m.status='active' ORDER BY m.created_at ASC LIMIT 1",[u.rows[0].id]);return send(res,200,{ok:true,user:{id:u.rows[0].id,email:u.rows[0].email,name:u.rows[0].name,...(b.rows[0]||{})}});}
  bad("Unknown authentication action.");
 }catch(e){console.error("ETHAN INVOICE AUTH:",e);return send(res,e.status||500,{ok:false,message:e.status?e.message:"Authentication could not be completed."});}
}