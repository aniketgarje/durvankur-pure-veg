import { firebaseConfig, SDK_VERSION } from "./firebase-config.js";
import { dayKey, events } from "./stats.js";

const PREF = "durvankur_analytics_preference";
let disabled = false;
try { disabled = localStorage.getItem(PREF) === "off"; } catch { /* session preference only */ }
const button = document.getElementById("analytics-toggle");
const stateText = document.getElementById("analytics-state");
let initPromise;
let seen = new Set();

function syncPreference(){
  if(button){
    button.textContent = disabled ? "Turn on" : "Turn off";
    button.setAttribute("aria-pressed", disabled ? "true" : "false");
  }
  if(stateText) stateText.textContent = disabled ? "Anonymous analytics are off." : "This page counts anonymous daily visits and link clicks.";
}
function initialize(){
  if(!initPromise) {
    initPromise = (async()=>{
      const base = "https://www.gstatic.com/firebasejs/" + SDK_VERSION + "/";
      const [appSdk,authSdk,dbSdk] = await Promise.all([
        import(base+"firebase-app.js"), import(base+"firebase-auth.js"), import(base+"firebase-database.js")
      ]);
      const app = appSdk.getApps().find(a => a.name === "durvankur-public") ?? appSdk.initializeApp(firebaseConfig, "durvankur-public");
      const auth = authSdk.getAuth(app);
      await auth.authStateReady();
      // The tracker uses a distinct Firebase app name from the admin dashboard.
      if(disabled) return null;
      const user = auth.currentUser ?? (await authSdk.signInAnonymously(auth)).user;
      if(!user.isAnonymous) return null;
      return {db:dbSdk.getDatabase(app), uid:user.uid, dbSdk};
    })().catch(err=>{
      // Keep the customer's links working even when Firebase is unavailable.
      console.warn("Engagement analytics unavailable",err?.code ?? "startup");
      return null;
    });
  }
  return initPromise;
}
async function record(type){
  if(disabled || !events.includes(type)) return;
  const day=dayKey();
  const token=day+":"+type;
  if(seen.has(token)) return;
  seen.add(token);
  const connection=await initialize();
  if(disabled || !connection) return;
  const {db,uid,dbSdk}=connection;
  try{
    // At most one of each event per Firebase anonymous ID per IST day.
    // Firebase rules reject overwrites. A repeat on another page load is harmless.
    await dbSdk.set(dbSdk.ref(db,"days/"+day+"/"+uid+"/"+type), dbSdk.serverTimestamp());
  } catch(err){
    if(err?.code !== "PERMISSION_DENIED" && err?.code !== "permission-denied")
      console.warn("Engagement event not saved",err?.code ?? "write");
  }
}
syncPreference();
button?.addEventListener("click",()=>{
  disabled=!disabled;
  try{localStorage.setItem(PREF,disabled?"off":"on");}catch{}
  syncPreference();
  if(!disabled){
    initPromise=undefined;
    seen=new Set();
    void record("visit");
  }
});
document.addEventListener("click",event=>{
  const link=event.target instanceof Element ? event.target.closest("a.action") : null;
  if(!link) return;
  const type=link.classList.contains("instagram") ? "instagram" :
    link.classList.contains("whatsapp") ? "whatsapp" :
    link.classList.contains("review") ? "google_review" : null;
  if(type) void record(type);
  // Do not cancel the click, wait for Firebase, or change the destination.
});
void record("visit");
