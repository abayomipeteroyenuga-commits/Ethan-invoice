import logoUrl from "./Ethan Invoice Modern Logo.png";
import "./style.css";

const $ = (s, r=document) => r.querySelector(s);
const state = { user: null, authMode: "signup", invoices: [], customers: [], section: "dashboard", modal: "", selected: null };
const app = $("#app");
const currency = v => new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:2}).format(Number(v||0));
const date = v => v ? new Date(v).toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}) : "—";
const esc = v => String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const balance = i => Math.max(0,Number(i.total_amount)-Number(i.amount_paid));
const status = i => balance(i)<=0 ? "paid" : Number(i.amount_paid)>0 ? "partial" : (i.due_date && new Date(i.due_date)<new Date(new Date().toDateString()) ? "overdue":"unpaid");

async function api(action, data={}) {
  const res = await fetch("/api/invoices", {
    method: action === "load" ? "GET" : "POST",
    headers: { "Content-Type":"application/json" },
    credentials: "same-origin",
    body: action === "load" ? undefined : JSON.stringify({action,...data})
  });
  const result = await res.json().catch(()=>({message:"Server returned an invalid response."}));
  if (!res.ok) throw new Error(result.message || "Request failed.");
  return result;
}
function logo(){return `<div class="brand"><img class="brand-logo" src="${logoUrl}" alt="ETHAN INVOICE logo"><div><b>ETHAN <em>INVOICE</em></b><small>CREATE · SEND · TRACK · GET PAID</small></div></div>`}
function shell(content){
 app.innerHTML = `<div class="layout"><aside class="sidebar">${logo()}<div class="nav-label">WORKSPACE</div>
 <button data-page="dashboard" class="${state.section==="dashboard"?"active":""}">▦ <span>Overview</span></button>
 <button data-page="invoices" class="${state.section==="invoices"?"active":""}">▤ <span>Invoices</span></button>
 <button data-page="customers" class="${state.section==="customers"?"active":""}">♙ <span>Customers</span></button>
 <div class="side-bottom"><div class="secure"> <b>● Workspace secured</b><small>${esc(state.user?.name||"Account owner")}</small></div><button id="lock">↪ <span>Sign out</span></button></div></aside>
 <main class="main"><header><div><div class="eyebrow">ETHAN DIGITALS · FINANCE</div><h1>${state.section==="dashboard"?"Overview":state.section==="invoices"?"Invoices":"Customers"}</h1></div><div class="top-actions"><span class="live-dot">● Connected</span><button class="btn primary" id="new-invoice">＋ New invoice</button></div></header>${content}</main></div>${state.modal?modalMarkup():""}`;
}
function dashboard(){
 const total=state.invoices.reduce((s,i)=>s+Number(i.total_amount),0),paid=state.invoices.reduce((s,i)=>s+Number(i.amount_paid),0),due=total-paid;
 return `<section class="welcome"><div><span class="eyebrow light">YOUR BUSINESS FINANCE, SIMPLIFIED</span><h2>Good business starts<br>with <span>clear numbers.</span></h2><p>Create professional invoices, track payments and stay on top of what your customers owe.</p><button class="btn gold" id="new-invoice">＋ Create an invoice</button></div><div class="welcome-art">₦<small>INVOICE</small><b>✓</b></div></section>
 <section class="stats"><article><small>Total invoiced</small><strong>${currency(total)}</strong><span class="stat-icon blue">▤</span></article><article><small>Payments received</small><strong>${currency(paid)}</strong><span class="stat-icon green">↙</span></article><article><small>Outstanding</small><strong>${currency(due)}</strong><span class="stat-icon amber">◷</span></article><article><small>Invoices created</small><strong>${state.invoices.length}</strong><span class="stat-icon purple">▦</span></article></section>
 <section class="panel"><div class="panel-head"><div><h3>Recent invoices</h3><p>Your latest billing activity</p></div><button class="btn ghost" data-page="invoices">View all →</button></div>${invoiceTable(state.invoices.slice(0,6))}</section>`;
}
function invoiceTable(rows){
 if(!rows.length)return `<div class="empty"><div>▤</div><b>No invoices yet</b><p>Create your first invoice to start tracking payments.</p><button class="btn primary" id="new-invoice">＋ Create invoice</button></div>`;
 return `<div class="table-wrap"><table><thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>ISSUED</th><th>DUE DATE</th><th>AMOUNT</th><th>STATUS</th><th></th></tr></thead><tbody>${rows.map(i=>`<tr data-open="${i.id}"><td><b>${esc(i.invoice_number)}</b></td><td>${esc(i.customer_name||"Customer")}</td><td>${date(i.issue_date)}</td><td>${date(i.due_date)}</td><td><b>${currency(i.total_amount)}</b></td><td><span class="pill ${status(i)}">${status(i)}</span></td><td><button class="icon-btn" data-open="${i.id}">›</button></td></tr>`).join("")}</tbody></table></div>`;
}
function invoicesPage(){return `<section class="panel"><div class="panel-head"><div><h3>All invoices</h3><p>${state.invoices.length} records</p></div><input class="search" id="search" placeholder="Search invoice or customer…"></div><div id="invoice-list">${invoiceTable(state.invoices)}</div></section>`}
function customersPage(){return `<section class="panel"><div class="panel-head"><div><h3>Customer directory</h3><p>Manage the people and businesses you bill.</p></div><button class="btn primary" id="new-customer">＋ Add customer</button></div>${state.customers.length?`<div class="table-wrap"><table><thead><tr><th>NAME</th><th>EMAIL</th><th>PHONE</th><th>ADDED</th></tr></thead><tbody>${state.customers.map(c=>`<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.email||"—")}</td><td>${esc(c.phone||"—")}</td><td>${date(c.created_at)}</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty"><div>♙</div><b>No customers yet</b><p>Add a customer before creating an invoice.</p><button class="btn primary" id="new-customer">＋ Add customer</button></div>`}</section>`}
function render(){shell(state.section==="dashboard"?dashboard():state.section==="invoices"?invoicesPage():customersPage())}
function modalMarkup(){
 if(state.modal==="customer")return `<div class="overlay"><form class="modal" id="customer-form"><div class="modal-head"><div><h3>Add customer</h3><p>Save customer details for future invoices.</p></div><button type="button" class="x" data-close>×</button></div><label>Customer / business name<input name="name" required maxlength="160"></label><div class="two"><label>Email<input name="email" type="email"></label><label>Phone<input name="phone"></label></div><label>Address<textarea name="address"></textarea></label><div class="modal-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Save customer</button></div></form></div>`;
 if(state.modal==="invoice")return `<div class="overlay"><form class="modal wide" id="invoice-form"><div class="modal-head"><div><h3>Create invoice</h3><p>Prepare a professional bill for your customer.</p></div><button type="button" class="x" data-close>×</button></div><label>Customer<select name="customerId" required><option value="">Choose customer</option>${state.customers.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label><div class="two"><label>Issue date<input type="date" name="issueDate" value="${new Date().toISOString().slice(0,10)}" required></label><label>Due date<input type="date" name="dueDate"></label></div><div class="items-head"><b>Invoice items</b><button type="button" class="text-btn" id="add-item">＋ Add line</button></div><div id="items"><div class="item-row"><input name="description" placeholder="Description" required><input name="quantity" type="number" min=".01" step=".01" value="1" required><input name="unitPrice" type="number" min="0" step=".01" placeholder="Unit price" required></div></div><div class="two"><label>Discount (₦)<input name="discount" type="number" min="0" step=".01" value="0"></label><label>Tax (₦)<input name="tax" type="number" min="0" step=".01" value="0"></label></div><label>Notes / payment instructions<textarea name="notes" placeholder="Bank details, payment terms or a thank-you note"></textarea></label><div class="modal-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Create invoice</button></div></form></div>`;
 if(state.modal==="payment")return `<div class="overlay"><form class="modal" id="payment-form"><div class="modal-head"><div><h3>Record payment</h3><p>Outstanding: ${currency(balance(state.selected))}</p></div><button type="button" class="x" data-close>×</button></div><label>Amount received<input name="amount" type="number" min=".01" max="${balance(state.selected)}" step=".01" required></label><label>Payment method<select name="method"><option>transfer</option><option>cash</option><option>card</option><option>POS</option><option>other</option></select></label><label>Reference<input name="reference"></label><div class="modal-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Save payment</button></div></form></div>`;
 return "";
}
function lockScreen(message=""){
 const signup=state.authMode==="signup";
 app.innerHTML=`<main class="auth-hero"><section class="hero-brand-panel">
  <div class="hero-brand-top">${logo()}<span class="hero-badge">SMART BUSINESS BILLING</span></div>
  <div class="hero-copy"><span class="hero-kicker">BILLING, MADE BEAUTIFUL.</span><h1>Get paid faster.<br><em>Run business</em><br>smarter.</h1><p>Create polished invoices, manage customers and keep every payment organised — all from one simple workspace.</p>
   <div class="hero-benefits"><span><i>✓</i> Professional invoices</span><span><i>✓</i> Payment tracking</span><span><i>✓</i> Your own business workspace</span></div>
  </div>
  <div class="hero-bottom"><span>CREATE · SEND · TRACK · GET PAID</span><span>POWERED BY ETHAN DIGITALS</span></div>
  <div class="hero-orb orb-one"></div><div class="hero-orb orb-two"></div>
 </section>
 <section class="hero-auth-panel"><div class="auth-mobile-brand">${logo()}</div><div class="auth-form-wrap">
  <div class="auth-welcome"><span class="auth-kicker">${signup?"GET STARTED FOR FREE":"WELCOME BACK"}</span><h2>${signup?"Create your account":"Sign in to your account"}</h2><p>${signup?"Set up your workspace in just a few steps. Your account is activated immediately.":"Enter your details to continue to your invoice workspace."}</p></div>
  <form id="auth-form">${signup?`<div class="auth-field"><label>Full name</label><input name="name" autocomplete="name" placeholder="Your full name" required maxlength="120"></div><div class="auth-field"><label>Business name</label><input name="businessName" autocomplete="organization" placeholder="Your business name" required maxlength="160"></div><div class="auth-field"><label>Phone number <small>Optional</small></label><input name="phone" autocomplete="tel" placeholder="Your phone number"></div>`:""}<div class="auth-field"><label>Email address</label><input name="email" type="email" autocomplete="email" placeholder="you@example.com" required></div><div class="auth-field"><label>Password</label><input name="password" type="password" autocomplete="${signup?"new-password":"current-password"}" placeholder="At least 8 characters" minlength="8" required></div><div class="error">${esc(message)}</div><button class="btn primary auth-submit">${signup?"Create account":"Sign in"} <span>→</span></button></form>
  <div class="auth-toggle-line">${signup?"Already have an account?":"Don't have an account yet?"} <button type="button" id="auth-toggle">${signup?"Sign in":"Create account"}</button></div>
  <div class="auth-assurance"><span>⌑</span> Secure account · Instant activation · No email verification</div>
 </div><footer class="auth-footer">© 2027 ETHAN DIGITALS <span>·</span> ETHAN INVOICE</footer></section></main>`;
}
async function load(){
 try{const r=await api("load");state.invoices=r.invoices||[];state.customers=r.customers||[];render()}
 catch(e){if(e.message.toLowerCase().includes("sign in")||e.message.toLowerCase().includes("session")){state.user=null;lockScreen(e.message)}else throw e}
}
function toast(msg){let n=$("#toast");if(!n){n=document.createElement("div");n.id="toast";document.body.append(n)}n.textContent=msg;n.classList.add("show");setTimeout(()=>n.classList.remove("show"),2800)}
function formData(form){return Object.fromEntries(new FormData(form).entries())}
app.addEventListener("submit",async e=>{
 e.preventDefault();
 try{
  if(e.target.id==="auth-form"){
 const data=formData(e.target),action=state.authMode==="signup"?"signup":"login";
 const response=await fetch("/api/auth",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({action,...data})});
 const result=await response.json().catch(()=>({message:"Server returned an invalid response."}));
 if(!response.ok)throw new Error(result.message||"Authentication failed.");
 state.user=result.user;await load();return;
 }
  if(e.target.id==="customer-form"){await api("create_customer",formData(e.target));state.modal="";await load();toast("Customer saved");return}
  if(e.target.id==="invoice-form"){
   const f=e.target,fd=formData(f),rows=[...$("#items").querySelectorAll(".item-row")];
   const items=rows.map(r=>({description:$('input[name="description"]',r).value,quantity:Number($('input[name="quantity"]',r).value),unitPrice:Number($('input[name="unitPrice"]',r).value)}));
   await api("create_invoice",{...fd,items});state.modal="";await load();toast("Invoice created successfully");return;
  }
  if(e.target.id==="payment-form"){await api("record_payment",{invoiceId:state.selected.id,...formData(e.target)});state.modal="";await load();toast("Payment recorded");return}
 }catch(err){toast(err.message||"Something went wrong")}
});
app.addEventListener("click",async e=>{
 const page=e.target.closest("[data-page]")?.dataset.page;
 if(page){state.section=page;render();return}
 if(e.target.closest("#new-invoice")){if(!state.customers.length){state.modal="customer";toast("Add your first customer first")}else state.modal="invoice";render();return}
 if(e.target.closest("#new-customer")){state.modal="customer";render();return}
 if(e.target.closest("[data-close]")){state.modal="";render();return}
 if(e.target.id==="add-item"){const d=document.createElement("div");d.className="item-row";d.innerHTML='<input name="description" placeholder="Description" required><input name="quantity" type="number" min=".01" step=".01" value="1" required><input name="unitPrice" type="number" min="0" step=".01" placeholder="Unit price" required>';$("#items").append(d);return}
 if(e.target.closest("#lock")){await fetch("/api/auth",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({action:"logout"})});state.user=null;state.authMode="login";lockScreen();return}
 if(e.target.id==="auth-toggle"){state.authMode=state.authMode==="signup"?"login":"signup";lockScreen();return}
 const open=e.target.closest("[data-open]");if(open){try{const r=await api("invoice_detail",{id:open.dataset.open});state.selected=r.invoice;state.detail=r;state.modal="detail";renderDetail()}catch(err){toast(err.message)}return}
});
app.addEventListener("input",e=>{
 if(e.target.id==="search"){const q=e.target.value.toLowerCase();const filtered=state.invoices.filter(i=>(i.invoice_number+" "+(i.customer_name||"")).toLowerCase().includes(q));$("#invoice-list").innerHTML=invoiceTable(filtered)}
});
function renderDetail(){
 const d=state.detail,i=d.invoice;
 app.innerHTML=`<div class="detail-page"><button class="text-btn" id="back">← Back to invoices</button><div class="detail-actions"><button class="btn ghost" id="print">Print / Save PDF</button>${balance(i)>0?'<button class="btn primary" id="pay">＋ Record payment</button>':""}</div><div class="paper" id="print-area"><div class="paper-head">${logo()}<div class="invoice-stamp"><small>INVOICE</small><b>${esc(i.invoice_number)}</b><span class="pill ${status(i)}">${status(i)}</span></div></div><div class="paper-meta"><div><small>BILLED TO</small><h3>${esc(i.customer_name||"Customer")}</h3><p>${esc(i.customer_address||"")}<br>${esc(i.customer_email||"")}<br>${esc(i.customer_phone||"")}</p></div><div><small>INVOICE DETAILS</small><p>Issue date: <b>${date(i.issue_date)}</b><br>Due date: <b>${date(i.due_date)}</b><br>Currency: <b>${esc(i.currency)}</b></p></div></div><table><thead><tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>${d.items.map(x=>`<tr><td>${esc(x.description)}</td><td>${x.quantity}</td><td>${currency(x.unit_price)}</td><td>${currency(x.line_total)}</td></tr>`).join("")}</tbody></table><div class="totals"><p>Subtotal <b>${currency(i.subtotal)}</b></p><p>Discount <b>− ${currency(i.discount_amount)}</b></p><p>Tax <b>${currency(i.tax_amount)}</b></p><p class="grand">Total <b>${currency(i.total_amount)}</b></p><p>Amount paid <b>${currency(i.amount_paid)}</b></p><p class="grand">Balance due <b>${currency(balance(i))}</b></p></div><p class="thankyou">${esc(i.notes||"Thank you for your business.")}</p><footer>Generated with ETHAN INVOICE · POWERED BY ETHAN DIGITALS</footer></div><section class="panel payments"><h3>Payment history</h3>${d.payments.length?d.payments.map(p=>`<p>${date(p.received_at)} · ${esc(p.payment_method)} <b>${currency(p.amount)}</b></p>`).join(""):"<p>No payments recorded.</p>"}</section></div>`;
}
document.addEventListener("click",async e=>{
 if(e.target.id==="back"){state.section="invoices";render()}
 if(e.target.id==="print")window.print();
 if(e.target.id==="pay"){state.modal="payment";renderDetail();const div=document.createElement("div");div.innerHTML=modalMarkup();document.body.append(div.firstElementChild)}
});
fetch("/api/auth",{credentials:"same-origin"}).then(r=>r.json()).then(r=>{state.user=r.user||null;if(state.user)load();else lockScreen()}).catch(()=>lockScreen("Unable to connect. Please try again."));
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}));
