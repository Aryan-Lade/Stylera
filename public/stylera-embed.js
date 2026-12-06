(function(){"use strict";(function(){const n=document.currentScript,p=(n==null?void 0:n.getAttribute("data-stylera-store"))||"demo",u=(n==null?void 0:n.getAttribute("data-engine"))||"hybrid",m=(n==null?void 0:n.getAttribute("data-backend"))||"http://localhost:3001";function b(){var r,i,a,s,c,l;const o=((r=document.querySelector('meta[property="og:title"]'))==null?void 0:r.getAttribute("content"))||document.title||"Featured Product",t=((i=document.querySelector('meta[property="og:image"]'))==null?void 0:i.getAttribute("content"))||((a=document.querySelector('img[src*="product"]'))==null?void 0:a.getAttribute("src"))||"",e=((s=document.querySelector('meta[property="product:price:amount"]'))==null?void 0:s.getAttribute("content"))||((l=(c=document.querySelector(".price, .product-price, [data-price]"))==null?void 0:c.textContent)==null?void 0:l.trim())||"";return{title:o,image:t,price:e,storeId:p,engine:u,backendUrl:m}}function d(){const o=b();if(document.getElementById("stylera-embed-btn"))return;const e=document.createElement("button");e.id="stylera-embed-btn",e.innerHTML=`
      <span style="display:flex;align-items:center;gap:6px;font-family:system-ui,-apple-system,sans-serif;font-size:13px;font-weight:600;">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>
        </svg>
        Try On Live
      </span>
    `,Object.assign(e.style,{position:"fixed",bottom:"24px",right:"24px",zIndex:"2147483640",background:"linear-gradient(135deg, #ec4899 0%, #a855f7 100%)",color:"#ffffff",border:"none",borderRadius:"9999px",padding:"12px 20px",boxShadow:"0 10px 25px -5px rgba(236, 72, 153, 0.5), 0 8px 10px -6px rgba(168, 85, 247, 0.4)",cursor:"pointer",transition:"all 0.2s cubic-bezier(0.16, 1, 0.3, 1)"}),e.addEventListener("mouseenter",()=>{e.style.transform="translateY(-2px) scale(1.04)"}),e.addEventListener("mouseleave",()=>{e.style.transform="translateY(0) scale(1)"}),e.addEventListener("click",()=>{f(o)}),document.body.appendChild(e)}function f(o){var r;const t=document.createElement("div");t.id="stylera-tryon-modal",Object.assign(t.style,{position:"fixed",inset:"0",zIndex:"2147483647",backgroundColor:"rgba(15, 23, 42, 0.85)",backdropFilter:"blur(8px)",display:"flex",alignItems:"center",justifyContent:"center"});const e=document.createElement("div");Object.assign(e.style,{width:"420px",height:"680px",maxHeight:"92vh",backgroundColor:"#0f172a",borderRadius:"24px",border:"1px solid #334155",boxShadow:"0 25px 50px -12px rgba(0, 0, 0, 0.7)",position:"relative",overflow:"hidden",display:"flex",flexDirection:"column"}),e.innerHTML=`
      <div style="padding:16px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #1e293b;background:#0f172a;">
        <div style="display:flex;align-items:center;gap:8px;">
          <div style="width:28px;height:28px;border-radius:8px;background:linear-gradient(135deg,#ec4899,#a855f7);display:flex;align-items:center;justify-content:center;">
            <span style="color:#fff;font-size:14px;font-weight:bold;">S</span>
          </div>
          <div>
            <div style="color:#fff;font-size:13px;font-weight:600;">Stylera Live V-TON</div>
            <div style="color:#94a3b8;font-size:10px;">${o.title.slice(0,32)}</div>
          </div>
        </div>
        <button id="stylera-close-modal" style="background:transparent;border:none;color:#94a3b8;cursor:pointer;padding:6px;font-size:18px;">&times;</button>
      </div>
      <iframe src="${o.backendUrl}/business.html?embed=1&productUrl=${encodeURIComponent(window.location.href)}" style="flex:1;border:none;width:100%;height:100%;"></iframe>
    `,t.appendChild(e),document.body.appendChild(t),(r=t.querySelector("#stylera-close-modal"))==null||r.addEventListener("click",()=>{t.remove()}),t.addEventListener("click",i=>{i.target===t&&t.remove()})}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",d):d()})()})();
