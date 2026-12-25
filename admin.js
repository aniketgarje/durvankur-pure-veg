import { firebaseConfig, SDK_VERSION } from "./firebase-config.js";
import { dayKey, periodDays, summarize, events } from "./stats.js";

const $ = (id) => document.getElementById(id);
let period = 1, stopListener, activeUser, midnightTimer, currentDay = dayKey();
let authSdk, dbSdk, auth, db, loginAttempt = false, accessEpoch = 0, lastAuthMessage = "";
const num = new Intl.NumberFormat("en-IN");
function status(id, text = "", error = false) {
  const element = $(id);
  element.textContent = text;
  element.classList.toggle("error", error);
}
function clearMetrics() {
  for (const key of events) $(key).textContent="—";
  $("chart").replaceChildren(); $("daily-rows").replaceChildren();
  $("no-data").hidden=true;
}
function displayLogin() {
  stopListener?.(); stopListener=undefined;
  if(midnightTimer) clearInterval(midnightTimer);
  midnightTimer=undefined;activeUser=undefined;
  $("login-view").hidden=false; $("dashboard").hidden=true; $("logout").hidden=true;
  clearMetrics();
}
function shortDate(key) {
  const date = new Date(key+"T12:00:00Z");
  return new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"short",timeZone:"Asia/Kolkata"}).format(date);
}
function showData(snapshot, days) {
  const {totals,rows} = summarize(snapshot.val(),days);
  for(const key of events) $(key).textContent=num.format(totals[key]);
  const maximum=Math.max(1,...rows.map(row=>row.visit));
  const chart=$("chart");chart.replaceChildren();
  for(const row of rows){
    const col=document.createElement("div");col.className="chart-col";
    col.title=shortDate(row.day)+": "+row.visit+" visits";
    if(rows.length<=7){
      const value=document.createElement("span");value.className="value";value.textContent=num.format(row.visit);col.append(value);
    }
    const bar=document.createElement("div");bar.className=row.visit?"bar":"bar zero";
    bar.style.height=Math.max(1.1,row.visit/maximum*85)+"%";col.append(bar);
    chart.append(col);
  }
  $("axis-start").textContent=shortDate(days[0]);
  $("axis-end").textContent=days.length>1?shortDate(days.at(-1)):"";
  const tbody=$("daily-rows");tbody.replaceChildren();
  for(const row of [...rows].reverse()){
    const tr=document.createElement("tr");
    for(const value of [shortDate(row.day),...events.map(k=>num.format(row[k]))]){
      const td=document.createElement("td");td.textContent=value;tr.append(td);
    }
    tbody.append(tr);
  }
  $("no-data").hidden=Object.values(totals).some(n=>n>0);
  status("data-status","Live data · Updates automatically");
}
function listenPeriod(){
  stopListener?.();stopListener=undefined; clearMetrics();
  if(!activeUser)return;
  const days=periodDays(period);currentDay=dayKey();
  $("period-label").textContent=days.length===1?shortDate(days[0])+" · IST":shortDate(days[0])+" – "+shortDate(days.at(-1))+" · IST";
  for(const button of document.querySelectorAll("[data-period]")) button.setAttribute("aria-pressed",Number(button.dataset.period)===period?"true":"false");
  status("data-status","Loading engagement…");
  const query=dbSdk.query(dbSdk.ref(db,"days"),dbSdk.orderByKey(),dbSdk.startAt(days[0]),dbSdk.endAt(days.at(-1)));
  stopListener=dbSdk.onValue(query,snapshot=>showData(snapshot,days),err=>{
    clearMetrics();status("data-status","Cannot read engagement data. Check that the database rules are published and your UID is listed under admins.",true);
    console.warn("Dashboard database read failed",err?.code);
  });
}
async function handleAuth(user){
  const epoch=++accessEpoch;
  displayLogin();
  if(!user){
    if(!loginAttempt) status("login-status",lastAuthMessage,Boolean(lastAuthMessage));
    return;
  }
  status("login-status","Checking administrator access…");
  $("login-button").disabled=true;
  try {
    const admin=await dbSdk.get(dbSdk.ref(db,"admins/"+user.uid));
    if(epoch!==accessEpoch)return;
    if(admin.val()!==true){
      lastAuthMessage="This account has no admin access. Add its UID under admins in Realtime Database.";
      await authSdk.signOut(auth);
      status("login-status",lastAuthMessage,true);
      return;
    }
    activeUser=user;
    $("login-view").hidden=true;$("dashboard").hidden=false;$("logout").hidden=false;
    listenPeriod();
    midnightTimer=setInterval(()=>{if(dayKey()!==currentDay)listenPeriod();},60000);
  }catch(error){
    if(epoch!==accessEpoch)return;
    lastAuthMessage="Admin access could not be verified. Check your Firebase database rules and connection, then try again.";
    await authSdk.signOut(auth).catch(()=>{});status("login-status",lastAuthMessage,true);
  }finally{ $("login-button").disabled=false; }
}
for(const button of document.querySelectorAll("[data-period]")){
  button.addEventListener("click",()=>{period=Number(button.dataset.period);listenPeriod();});
}
$("login-form").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!auth || loginAttempt) return;
  lastAuthMessage="";loginAttempt=true;$("login-button").disabled=true;status("login-status","Signing in…");
  try{
    await authSdk.signInWithEmailAndPassword(auth,$("email").value.trim(),$("password").value);
    $("password").value="";
  }catch(error){
    const code=error?.code;
    status("login-status",code==="auth/too-many-requests"?"Too many attempts. Try again later.":code==="auth/operation-not-allowed"?"Enable Email/Password sign-in in Firebase Authentication.":code==="auth/network-request-failed"?"Network unavailable. Check your connection.":"Sign-in failed. Check your email and password.",true);
  }finally{loginAttempt=false;$("login-button").disabled=false;}
});
$("logout").addEventListener("click",async ()=>{
  $("logout").disabled=true;
  try {lastAuthMessage="";await authSdk.signOut(auth);status("login-status","Signed out.");}
  catch {status("data-status","Could not sign out. Please try again.",true);}
  finally{$("logout").disabled=false;}
});
async function start(){
  const base = "https://www.gstatic.com/firebasejs/"+SDK_VERSION+"/";
  try{
    let appSdk;
    [appSdk,authSdk,dbSdk]=await Promise.all([
      import(base+"firebase-app.js"),import(base+"firebase-auth.js"),import(base+"firebase-database.js")
    ]);
    const app=appSdk.initializeApp(firebaseConfig,"durvankur-admin");
    auth=authSdk.getAuth(app);db=dbSdk.getDatabase(app);
    // An admin session is limited to this browser tab/session.
    await authSdk.setPersistence(auth,authSdk.browserSessionPersistence);
    $("login-button").disabled=false;
    authSdk.onAuthStateChanged(auth,handleAuth,()=>status("login-status","Authentication service unavailable.",true));
  }catch(error){
    status("login-status","Firebase could not load. Check your network connection and reload the page.",true);
    console.warn("Dashboard setup error",error?.code ?? "startup");
  }
}
void start();
