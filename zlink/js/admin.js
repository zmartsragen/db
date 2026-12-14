import { auth } from "./firebase.js";
import { createUserWithEmailAndPassword, getAuth as getSecondaryAuth, signOut as secondarySignOut } from "https://www.gstatic.com/firebasejs/12.2.1/firebase-auth.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.2.1/firebase-app.js";
import { firebaseConfig } from "./firebase-config.js";
import { guard,qs,qsa,esc,fmtDate,toast,logout,getUsers,saveUserProfile,getBcls,saveBcl,getAssignments,createAssignment,getDeliveries,uploadBclPhoto } from "./common.js";

let bcls=[],users=[],assignments=[],deliveries=[],profile;
const $=qs;

function setLoading(show,message="Memuat data..."){
  const el=$("#loadingOverlay"); if(!el)return;
  el.classList.toggle("hidden",!show);
  const text=$("#loadingText"); if(text)text.textContent=message;
}
function monthOf(v){
  if(!v)return "";
  const d=new Date(v); if(Number.isNaN(d.getTime()))return "";
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
}
function monthLabel(m){
  if(!m)return "Semua bulan";
  const [y,mo]=m.split("-"); return new Date(Number(y),Number(mo)-1,1).toLocaleDateString("id-ID",{month:"long",year:"numeric"});
}
function driveImageUrl(url=""){const u=String(url);const m=u.match(/(?:file\/d\/|[?&]id=)([a-zA-Z0-9_-]+)/);return m?`https://drive.google.com/thumbnail?id=${m[1]}&sz=w1600`:u}
function photoThumb(url,alt="Foto BCL",cls="bcl-thumb"){if(!url)return '<span class="muted">Belum ada foto</span>';return `<img class="${cls}" src="${esc(driveImageUrl(url))}" alt="${esc(alt)}" loading="lazy" data-zoom-src="${esc(driveImageUrl(url))}" onerror="this.style.display='none'">`}
function bindPhotoZoom(){qsa("[data-zoom-src]").forEach(img=>img.onclick=()=>showPhotoZoom(img.dataset.zoomSrc,img.alt))}
function showPhotoZoom(src,alt){let dlg=$("#photoZoomDialog");if(!dlg){dlg=document.createElement("dialog");dlg.id="photoZoomDialog";dlg.className="photo-zoom-dialog";dlg.innerHTML='<button type="button" class="photo-zoom-close" aria-label="Tutup">×</button><img alt="">';document.body.appendChild(dlg);dlg.querySelector("button").onclick=()=>dlg.close();dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()})}dlg.querySelector("img").src=src;dlg.querySelector("img").alt=alt||"Foto";dlg.showModal()}
async function fileAsDataUrl(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error("Gagal membaca file foto."));r.readAsDataURL(file)})}

function escapePrint(s=""){return String(s).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]))}

setLoading(true,"Memuat data admin...");
guard("admin",async(user,p)=>{
  profile=p;$("#adminName").textContent=p.name||user.email;bind();
  try{await loadAll();renderAll()}catch(e){toast(e.message||"Gagal memuat data.","error")}
  finally{setLoading(false)}
});

function bind(){
 $("#logoutBtn").onclick=logout;
 qsa(".nav-btn").forEach(b=>b.onclick=()=>showView(b.dataset.view));
 $("#addBclBtn").onclick=()=>showBclForm();
 $("#addAssignmentBtn").onclick=showAssignmentForm;
 $("#addUserBtn").onclick=showUserForm;
 $("#distanceZmart").onchange=()=>renderDistance();$("#distanceBcl").onchange=()=>renderDistanceMap();
 $("#bclSearch").oninput=renderBcl;$("#bclStatus").onchange=renderBcl;
 $("#assignmentStatus").onchange=renderAssignments;
 $("#dashboardMonth").onchange=renderStats;
 $("#dashboardAllMonths").onclick=()=>{$("#dashboardMonth").value="";renderStats()};
 $("#deliverySearch").oninput=renderDeliveries;$("#deliveryStatus").onchange=renderDeliveries;
 $("#deliveryMonth").onchange=()=>{updateDeliveryQuickState();renderDeliveries()};
 $("#resetDeliveryFilter").onclick=resetDeliveryFilters;
 $("#deliveryThisMonth").onclick=()=>{const d=new Date();$("#deliveryMonth").value=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;updateDeliveryQuickState();renderDeliveries()};
 $("#deliveryAllMonths").onclick=()=>{$("#deliveryMonth").value="";updateDeliveryQuickState();renderDeliveries()};
 $("#makeSpjBtn").onclick=()=>showSpjForm("admin");
}
function showView(v){qsa(".nav-btn").forEach(x=>x.classList.toggle("active",x.dataset.view===v));qsa(".view").forEach(x=>x.classList.toggle("active",x.id==="view-"+v));if(v==="distance"&&distanceMap)setTimeout(()=>distanceMap.invalidateSize(),180);if(v==="mapping")setTimeout(renderAllBclMapping,180)}
async function loadAll(){[bcls,users,assignments,deliveries]=await Promise.all([getBcls(),getUsers(),getAssignments(),getDeliveries()]);}

function renderAll(){renderStats();renderBcl();renderAssignments();updateDeliveryQuickState();renderDeliveries();renderUsers();renderDistanceOptions()}
function renderStats(){
 const m=$("#dashboardMonth")?.value||"";
 let total=0,assigned=0,done=0,pending=0;
 if(!m){
   total=bcls.length;
   assigned=bcls.filter(x=>x.status==="DITUGASKAN").length;
   done=bcls.filter(x=>x.status==="SELESAI").length;
   pending=assignments.filter(x=>x.status!=="DONE").length;
 }else{
   // Statistik bulanan mengikuti aktivitas pada bulan tersebut, bukan status terakhir BCL.
   // Total BCL = BCL yang dibuat pada bulan pilihan.
   total=bcls.filter(x=>monthOf(x.createdAt)===m).length;
   const periodAssignments=assignments.filter(x=>monthOf(x.createdAt)===m);
   assigned=new Set(periodAssignments.map(x=>x.bclId)).size;
   done=assignments.filter(x=>x.status==="DONE"&&monthOf(x.completedAt)===m).length;
   pending=periodAssignments.filter(x=>x.status!=="DONE").length;
 }
 $("#statBcl").textContent=total;
 $("#statAssigned").textContent=assigned;
 $("#statDone").textContent=done;
 $("#statPending").textContent=pending;
 const periodDeliveries=m?deliveries.filter(x=>monthOf(x.createdAt)===m):deliveries;
 const counts={SUBMITTED:periodDeliveries.filter(x=>x.status==="SUBMITTED").length,VERIFIED:periodDeliveries.filter(x=>x.status==="VERIFIED").length};
 $("#statusBars").innerHTML=Object.entries(counts).map(([k,v])=>`<div class="bar-row"><span>${k}</span><b>${v}</b></div>`).join("")||`<p class="muted">Belum ada penyaluran.</p>`;
 const recent=periodDeliveries.slice(0,6);
 $("#recentDeliveries").innerHTML=recent.map(d=>`<div class="list-row"><div><b>${esc(d.bclName||d.bclId)}</b><small>${esc(d.zmartName||"ZMart")} • ${fmtDate(d.createdAt)}</small></div><span class="badge">${esc(d.status)}</span></div>`).join("")||`<p class="muted">Belum ada data.</p>`;
 const period=$("#dashboardPeriod");
 if(period)period.textContent=m?`Menampilkan data bulan ${monthLabel(m)}`:"Menampilkan semua bulan";
}

function renderBcl(){
 const s=($("#bclSearch").value||"").toLowerCase(),st=$("#bclStatus").value;
 const rows=bcls.filter(x=>(!st||x.status===st)&&[x.id,x.name,x.district,x.village].join(" ").toLowerCase().includes(s));
 $("#bclTable").innerHTML=`<table><thead><tr><th>ID</th><th>Foto</th><th>Penerima</th><th>Wilayah</th><th>Status</th><th>Lokasi</th><th>QR</th><th>Aksi</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.id)}</td><td>${photoThumb(x.photoUrl,"Foto "+x.name)}</td><td><b>${esc(x.name)}</b><small>${esc(x.address||"")}</small></td><td>${esc(x.district||"-")}<br>${esc(x.village||"-")}</td><td><span class="badge">${esc(x.status||"BELUM_DITUGASKAN")}</span></td><td>${x.mapsUrl?`<a class="btn small" target="_blank" rel="noopener noreferrer" href="${esc(x.mapsUrl)}">🗺️ Maps</a>`:'<span class="muted">Belum ada</span>'}</td><td><button class="btn small" data-qr-bcl="${esc(x.id)}">▣ QR</button></td><td><button class="btn small" data-edit-bcl="${esc(x.id)}">Edit</button></td></tr>`).join("")||`<tr><td colspan="8">Belum ada BCL.</td></tr>`}</tbody></table>`;
 qsa("[data-edit-bcl]").forEach(b=>b.onclick=()=>showBclForm(b.dataset.editBcl));qsa("[data-qr-bcl]").forEach(b=>b.onclick=()=>showQr(b.dataset.qrBcl));bindPhotoZoom();
}

function showQr(id){
 const x=bcls.find(v=>v.id===id);if(!x)return;
 openModal(`<h2>Kartu BCL</h2><p><b>${esc(x.name)}</b><br><span class="muted">ID: ${esc(x.id)}</span></p><div id="qrCanvas" class="qr-box"></div><div class="inline"><button id="printBclCard" class="btn primary">🖨️ Cetak Kartu BCL</button><button id="downloadQr" class="btn">Download QR</button><button id="closeQr" class="btn ghost">Tutup</button></div>`);
 const box=$("#qrCanvas");
 if(typeof QRCode==="undefined"){box.innerHTML=`<p class="muted">Library QR belum termuat.</p>`;return}
 new QRCode(box,{text:x.id,width:220,height:220,correctLevel:QRCode.CorrectLevel.M});
 $("#downloadQr").onclick=()=>{const img=box.querySelector("img");const canvas=box.querySelector("canvas");const src=img?.src||canvas?.toDataURL("image/png");if(!src)return;const a=document.createElement("a");a.href=src;a.download=`QR-${x.id}.png`;a.click()};
 $("#printBclCard").onclick=()=>printBclCard(x,box);
 $("#closeQr").onclick=()=>$("#modal").close();
}
function printBclCard(x,box){
 const img=box.querySelector("img"),canvas=box.querySelector("canvas"),qr=img?.src||canvas?.toDataURL("image/png")||"";
 const w=window.open("","_blank","width=520,height=720");
 if(!w){toast("Popup diblokir browser. Izinkan popup untuk mencetak kartu.","error");return}
 w.document.write(`<!doctype html><html><head><title>Kartu BCL ${escapePrint(x.id)}</title><style>
 body{font-family:Arial,sans-serif;background:#f3f7f4;margin:0;padding:25px}.card{width:350px;margin:auto;background:#fff;border:2px solid #087f5b;border-radius:22px;padding:22px;text-align:center;box-shadow:0 10px 30px #0002}.brand{font-size:13px;font-weight:800;color:#087f5b;letter-spacing:2px}.wr{font-size:34px;font-weight:950;margin:8px 0;color:#164537}.title{font-size:20px;font-weight:900}.id{display:inline-block;background:#e7f5ee;color:#087f5b;border-radius:20px;padding:6px 12px;font-weight:800;margin:8px}.data{text-align:left;border-top:1px solid #d5e6dd;margin-top:14px;padding-top:12px;font-size:13px;line-height:1.55}.qr{width:180px;height:180px;margin:15px auto 5px}.note{font-size:10px;color:#6f817a;margin-top:12px}@media print{body{background:#fff;padding:0}.card{box-shadow:none}}</style></head><body><div class="card"><div class="brand">BAZNAS KABUPATEN SRAGEN</div><div class="wr">WR</div><div class="title">DATA BCL</div><div class="id">${escapePrint(x.id)}</div><img class="qr" src="${qr}"><div class="data"><b>Nama:</b> ${escapePrint(x.name)}<br><b>Kecamatan:</b> ${escapePrint(x.district||"-")}<br><b>Desa/Kelurahan:</b> ${escapePrint(x.village||"-")}<br><b>Alamat:</b> ${escapePrint(x.address||"-")}<br><b>No. Kartu/Identitas:</b> ${escapePrint(x.cardNo||"-")}</div><div class="note">Kartu BCL • Simpan kartu untuk proses verifikasi penyaluran</div></div><script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
 w.document.close();
}

function renderAssignments(){
 const st=$("#assignmentStatus").value;
 const rows=assignments.filter(x=>!st||(st==="DONE"?x.status==="DONE":x.status!=="DONE"));
 $("#assignmentTable").innerHTML=`<table><thead><tr><th>BCL</th><th>ZMart</th><th>Paket</th><th>Status</th><th>Dibuat / Deadline</th></tr></thead><tbody>${rows.map(x=>`<tr><td><b>${esc(x.bclName)}</b><small>${esc(x.bclId)}</small></td><td>${esc(x.zmartName)}</td><td>${esc(x.packageName||"-")}<small>${esc((x.items||[]).map(i=>i.name).join(", "))}</small></td><td><span class="badge ${x.status==="DONE"?"":"pending-badge"}">${x.status==="DONE"?"SELESAI":"BELUM SELESAI"}</span></td><td>${fmtDate(x.createdAt)}<small class=\"${x.deadline && x.status!=="DONE" && new Date(x.deadline)<new Date()?"danger":"muted"}\">Batas: ${x.deadline?fmtDate(x.deadline):"Tidak ditentukan"}</small></td></tr>`).join("")||`<tr><td colspan="5">Belum ada penugasan.</td></tr>`}</tbody></table>`;
}

function renderDeliveries(){
 const s=($("#deliverySearch").value||"").trim().toLowerCase(),st=$("#deliveryStatus").value,m=$("#deliveryMonth").value;
 const rows=deliveries.filter(x=>(!st||x.status===st)&&(!m||monthOf(x.createdAt)===m)&&[x.bclId,x.bclName,x.zmartName,x.district,x.village].join(" ").toLowerCase().includes(s));
 const total=deliveries.length;
 $("#deliveryTable").innerHTML=`<div class="table-meta"><div><b>${rows.length}</b> penyaluran ditemukan <small>${m?`• ${monthLabel(m)}`:"• Semua periode"}</small></div><span>${total} total data</span></div><table><thead><tr><th>Waktu</th><th>BCL</th><th>ZMart</th><th>Lokasi</th><th>Status</th><th>Bukti</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${fmtDate(x.createdAt)}</td><td><b>${esc(x.bclName)}</b><small>${esc(x.bclId)}</small></td><td>${esc(x.zmartName)}</td><td>${esc(x.district||"-")}<br><small>${x.latitude??"-"}, ${x.longitude??"-"}</small></td><td><span class="badge">${esc(x.status)}</span></td><td>${x.photoUrl?`<a target="_blank" rel="noopener noreferrer" href="${esc(x.photoUrl)}"><img class="evidence-thumb" loading="lazy" src="${esc(driveImageUrl(x.photoUrl))}" alt="Foto laporan" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-flex'"></a><a class="btn small" style="display:none" target="_blank" rel="noopener noreferrer" href="${esc(x.photoUrl)}">Buka foto</a>`:"-"}</td></tr>`).join("")||`<tr><td colspan="6"><div class="empty-state">Belum ada penyaluran yang sesuai filter.</div></td></tr>`}</tbody></table>`;
 updateDeliveryFilterSummary(rows.length);
}
function resetDeliveryFilters(){
 $("#deliverySearch").value="";$("#deliveryStatus").value="";$("#deliveryMonth").value="";updateDeliveryQuickState();renderDeliveries();
}
function updateDeliveryQuickState(){
 const m=$("#deliveryMonth").value,d=new Date(),current=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
 $("#deliveryThisMonth")?.classList.toggle("active",m===current);
 $("#deliveryAllMonths")?.classList.toggle("active",!m);
 const btn=$("#makeSpjBtn");if(btn){btn.disabled=!m;btn.title=m?"Buat SPJ dari bulan terpilih":"Pilih bulan terlebih dahulu"}
}
function updateDeliveryFilterSummary(count){
 const s=($("#deliverySearch").value||"").trim(),st=$("#deliveryStatus").value,m=$("#deliveryMonth").value;
 const parts=[];if(m)parts.push(`Bulan: ${monthLabel(m)}`);if(st)parts.push(`Status: ${st}`);if(s)parts.push(`Pencarian: “${esc(s)}”`);
 $("#deliveryFilterSummary").innerHTML=parts.length?`<b>Filter aktif:</b> ${parts.join(" • ")} <span>→ ${count} data</span>`:`Menampilkan <b>semua ${count} penyaluran</b>`;
}

function renderUsers(){
 const rows=users.filter(x=>x.role==="zmart");
 $("#userTable").innerHTML=`<table><thead><tr><th>Nama</th><th>Email</th><th>Wilayah</th><th>Lokasi</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${rows.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.email)}</td><td>${esc(x.area||"-")}</td><td>${x.mapsUrl?`<a class="btn small" target="_blank" rel="noopener noreferrer" href="${esc(x.mapsUrl)}">🗺️ Maps</a>`:"-"}<small>${x.latitude!=null&&x.longitude!=null?`${x.latitude}, ${x.longitude}`:"Koordinat belum diisi"}</small></td><td><span class="badge ${x.active===false?"danger":""}">${x.active===false?"Nonaktif":"Aktif"}</span></td><td><button class="btn small" data-edit-zmart-location="${esc(x.uid)}">Edit Lokasi</button></td></tr>`).join("")||`<tr><td colspan="6">Belum ada ZMart.</td></tr>`}</tbody></table>`;
 qsa("[data-edit-zmart-location]").forEach(btn=>btn.onclick=()=>showZmartLocationForm(btn.dataset.editZmartLocation));
}
function showZmartLocationForm(uid){
 const x=users.find(v=>v.uid===uid);if(!x)return;
 openModal(`<h2>Lokasi ${esc(x.name)}</h2><form id="zmartLocationForm"><label>Link Google Maps<input name="mapsUrl" type="url" value="${esc(x.mapsUrl||"")}" placeholder="https://maps.google.com/..."></label><div class="grid-2"><label>Latitude<input name="latitude" type="number" step="any" value="${x.latitude??""}" placeholder="-7.4"></label><label>Longitude<input name="longitude" type="number" step="any" value="${x.longitude??""}" placeholder="110.9"></label></div><small class="muted">Masukkan koordinat titik toko/gudang ZMart. Koordinat ini digunakan sebagai titik awal perhitungan jarak ke BCL.</small><button class="btn primary full" id="saveZmartLocation">Simpan Lokasi</button></form>`);
 $("#zmartLocationForm").onsubmit=async e=>{e.preventDefault();const btn=$("#saveZmartLocation");btn.disabled=true;setLoading(true,"Menyimpan lokasi ZMart...");try{const f=new FormData(e.target);await saveUserProfile({uid:x.uid,email:x.email,name:x.name,nip:x.nip||"",jabatan:x.jabatan||"ZMart Deliver",role:"zmart",area:x.area||"",status:x.active===false?"NONAKTIF":"AKTIF",mapsUrl:f.get("mapsUrl"),latitude:f.get("latitude"),longitude:f.get("longitude")});await loadAll();renderAll();$("#modal").close();toast("Lokasi ZMart diperbarui.")}catch(err){toast(err.message,"error");btn.disabled=false}finally{setLoading(false)}};
}


// Koordinat dibaca dari field latitude/longitude atau URL Google Maps.
function locationCoords(item){
 if(!item)return null;
 const directLat=Number(item.latitude??item.lat),directLng=Number(item.longitude??item.lng??item.lon);
 if(Number.isFinite(directLat)&&Number.isFinite(directLng)&&Math.abs(directLat)<=90&&Math.abs(directLng)<=180&&(item.latitude!=null||item.lat!=null)&&(item.longitude!=null||item.lng!=null||item.lon!=null))return {lat:directLat,lng:directLng};
 const url=String(item.mapsUrl||item.locationUrl||item.mapUrl||"");
 const patterns=[/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/];
 for(const re of patterns){const m=url.match(re);if(m){const lat=Number(m[1]),lng=Number(m[2]);if(Math.abs(lat)<=90&&Math.abs(lng)<=180)return {lat,lng}}}
 return null;
}
function kmBetween(a,b){
 const rad=v=>v*Math.PI/180,R=6371,dLat=rad(b.lat-a.lat),dLng=rad(b.lng-a.lng);
 const h=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLng/2)**2;
 return 2*R*Math.asin(Math.sqrt(h));
}
let distanceMap=null,distanceMarkers=[],distanceRoute=null,distanceRouteToken=0;
let allBclMap=null,allBclMarkers=[];
function renderDistanceOptions(){
 const z=$("#distanceZmart"),b=$("#distanceBcl");if(!z||!b)return;
 const oldZ=z.value,oldB=b.value;
 z.innerHTML='<option value="">Pilih ZMart</option>'+users.filter(x=>x.role==="zmart"&&x.active!==false).map(x=>`<option value="${esc(x.uid)}">${esc(x.name||x.email)}</option>`).join("");
 b.innerHTML='<option value="">Pilih BCL</option>'+bcls.map(x=>`<option value="${esc(x.id)}">${esc(x.name||x.id)} — ${esc(x.district||"")}</option>`).join("");
 if(users.some(x=>x.uid===oldZ))z.value=oldZ;
 if(bcls.some(x=>x.id===oldB))b.value=oldB;
 renderDistance();
}
function renderDistance(){
 const z=users.find(x=>x.uid===$("#distanceZmart")?.value);
 const rows=bcls.map(x=>({bcl:x,coords:locationCoords(x),zcoords:locationCoords(z)}))
  .map(r=>({...r,km:r.coords&&r.zcoords?kmBetween(r.zcoords,r.coords):null}))
  .sort((a,b)=>(a.km??Infinity)-(b.km??Infinity));
 const valid=rows.filter(x=>x.km!==null);
 const nearest=valid.slice(0,5);
 $("#distanceSummary").innerHTML=z?`<div><span>Total BCL</span><b>${rows.length}</b></div><div><span>Lokasi terhitung</span><b>${valid.length}</b></div><div><span>Rata-rata jarak</span><b>${valid.length?(valid.reduce((s,x)=>s+x.km,0)/valid.length).toFixed(2)+" km":"—"}</b></div>`:"<p class='muted'>Pilih ZMart untuk menghitung jarak ke seluruh BCL.</p>";
 $("#distanceTable").innerHTML=`<table><thead><tr><th>No.</th><th>Nama BCL</th><th>Wilayah</th><th>Jarak estimasi</th><th>Koordinat</th><th>Aksi</th></tr></thead><tbody>${nearest.map((r,i)=>`<tr><td>${i+1}</td><td><b>${esc(r.bcl.name||r.bcl.id)}</b><small>${esc(r.bcl.id)}</small></td><td>${esc(r.bcl.district||"-")} / ${esc(r.bcl.village||"-")}</td><td><b>${r.km===null?"Lokasi belum lengkap":r.km.toFixed(2)+" km"}</b></td><td>${r.coords?`${r.coords.lat.toFixed(5)}, ${r.coords.lng.toFixed(5)}`:"—"}</td><td><button class="btn small" data-distance-bcl="${esc(r.bcl.id)}" ${!z||!r.coords||!locationCoords(z)?"disabled":""}>Lihat Peta</button></td></tr>`).join("")||'<tr><td colspan="6">Belum ada BCL dengan koordinat yang dapat dihitung.</td></tr>'}</tbody></table>`;
 qsa("[data-distance-bcl]").forEach(btn=>btn.onclick=()=>{$("#distanceBcl").value=btn.dataset.distanceBcl;renderDistanceMap()});
 if(!$("#distanceBcl").value&&valid.length)$("#distanceBcl").value=valid[0].bcl.id;
 renderDistanceMap();
}
function renderDistanceMap(){
 const routeToken=++distanceRouteToken;
 const z=users.find(x=>x.uid===$("#distanceZmart")?.value),b=bcls.find(x=>x.id===$("#distanceBcl")?.value);
 const zc=locationCoords(z),bc=locationCoords(b),info=$("#distanceMapInfo");
 if(typeof L==="undefined"){info.textContent="Pustaka peta tidak berhasil dimuat. Periksa koneksi internet.";return}
 if(!distanceMap){distanceMap=L.map("distanceMap").setView([-7.4,110.9],9);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(distanceMap)}
 distanceMarkers.forEach(m=>distanceMap.removeLayer(m));distanceMarkers=[];
 if(distanceRoute){distanceMap.removeLayer(distanceRoute);distanceRoute=null}
 if(!z||!b){info.textContent="Pilih ZMart dan BCL untuk menampilkan kedua titik.";setTimeout(()=>distanceMap.invalidateSize(),100);return}
 if(!zc||!bc){info.textContent=`Koordinat belum tersedia untuk ${!zc?(z.name||"ZMart"):""} ${!bc?(b.name||"BCL"):""}. Isi tautan Google Maps yang memuat koordinat (format pin) pada data masing-masing.`;setTimeout(()=>distanceMap.invalidateSize(),100);return}
 const zm=L.marker([zc.lat,zc.lng]).addTo(distanceMap).bindPopup(`<b>${esc(z.name||"ZMart")}</b><br>Titik ZMart`).openPopup();
 const bm=L.marker([bc.lat,bc.lng]).addTo(distanceMap).bindPopup(`<b>${esc(b.name||"BCL")}</b><br>Titik BCL`);
 distanceMarkers.push(zm,bm);distanceMap.fitBounds([[zc.lat,zc.lng],[bc.lat,bc.lng]],{padding:[35,35],maxZoom:15});
 const km=kmBetween(zc,bc);info.innerHTML=`<b>${esc(z.name||"ZMart")}</b> → <b>${esc(b.name||"BCL")}</b>: ${km.toFixed(2)} km (garis lurus). <span id="roadDistanceStatus">Menghitung rute jalan…</span>`;
 // OSRM public demo service: route distance is an estimate and requires internet access.
 fetch(`https://router.project-osrm.org/route/v1/driving/${zc.lng},${zc.lat};${bc.lng},${bc.lat}?overview=full&geometries=geojson`)
  .then(r=>{if(!r.ok)throw new Error("Rute tidak tersedia");return r.json()})
  .then(data=>{if(routeToken!==distanceRouteToken)return;if(!data.routes?.[0])throw new Error("Rute tidak ditemukan");const route=data.routes[0];distanceRoute=L.geoJSON(route.geometry,{style:{color:"#087f5b",weight:5,opacity:.8}}).addTo(distanceMap);distanceMap.fitBounds(distanceRoute.getBounds(),{padding:[35,35]});const el=$("#roadDistanceStatus");if(el)el.textContent=`Jarak jalan ± ${(route.distance/1000).toFixed(2)} km • waktu berkendara ± ${Math.round(route.duration/60)} menit.`})
  .catch(()=>{if(routeToken!==distanceRouteToken)return;const el=$("#roadDistanceStatus");if(el)el.textContent="Rute jalan tidak tersedia; jarak garis lurus tetap ditampilkan."});
 setTimeout(()=>distanceMap.invalidateSize(),150);
}

function renderAllBclMapping(){
 const mapEl=$("#allBclMap"),info=$("#mappingInfo");
 if(!mapEl||typeof L==="undefined"){if(info)info.textContent="Pustaka peta tidak berhasil dimuat. Periksa koneksi internet.";return}
 if(!allBclMap){allBclMap=L.map("allBclMap").setView([-7.4,110.9],9);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(allBclMap)}
 allBclMarkers.forEach(m=>allBclMap.removeLayer(m));allBclMarkers=[];
 const located=bcls.map(bcl=>({bcl,coords:locationCoords(bcl)})).filter(x=>x.coords);
 located.forEach(({bcl,coords})=>{
  const marker=L.marker([coords.lat,coords.lng]).addTo(allBclMap);
  marker.bindPopup(`<b>${esc(bcl.name||bcl.id)}</b><br>ID: ${esc(bcl.id)}<br>${esc(bcl.district||"-")} • ${esc(bcl.village||"-")}<br>${esc(bcl.address||"")}`);
  allBclMarkers.push(marker);
 });
 $("#mappingSummary").innerHTML=`<div><span>Total BCL</span><b>${bcls.length}</b></div><div><span>Titik di peta</span><b>${located.length}</b></div><div><span>Belum ada koordinat</span><b>${bcls.length-located.length}</b></div>`;
 if(located.length){const bounds=L.latLngBounds(located.map(x=>[x.coords.lat,x.coords.lng]));allBclMap.fitBounds(bounds,{padding:[30,30],maxZoom:14});info.textContent=`Menampilkan ${located.length} dari ${bcls.length} BCL. Klik penanda untuk melihat identitas dan wilayah.`}
 else{allBclMap.setView([-7.4,110.9],9);info.textContent="Belum ada BCL yang memiliki koordinat. Isi latitude/longitude atau tautan Google Maps yang memuat pin koordinat pada Data BCL."}
 setTimeout(()=>allBclMap.invalidateSize(),100);
}

function openModal(html){
 $("#modalBody").innerHTML=`<div class="modal-card"><button type="button" class="modal-close" id="modalCloseBtn" aria-label="Tutup">×</button>${html}</div>`;
 $("#modal").showModal();const close=$("#modalCloseBtn");if(close)close.onclick=()=>$("#modal").close();
}

function showBclForm(id=""){
 const x=bcls.find(v=>v.id===id)||{};
 openModal(`<h2>${id?"Edit":"Tambah"} BCL</h2><form id="bclForm"><label>ID BCL<input name="id" value="${esc(x.id||"BCL-"+Date.now())}" ${id?"readonly":""} required></label><label>Nama penerima<input name="name" value="${esc(x.name||"")}" required></label><label>Kecamatan<input name="district" value="${esc(x.district||"")}" required></label><label>Desa/Kelurahan<input name="village" value="${esc(x.village||"")}"></label><label>Alamat<textarea name="address">${esc(x.address||"")}</textarea></label><label>No. Kartu/Identitas<input name="cardNo" value="${esc(x.cardNo||"")}"></label><label>📍 Link Lokasi Rumah di Google Maps<input name="mapsUrl" type="url" value="${esc(x.mapsUrl||"")}" placeholder="https://maps.google.com/..."></label><div class="grid-2"><label>Latitude<input name="latitude" type="number" step="any" value="${x.latitude??""}" placeholder="-7.4"></label><label>Longitude<input name="longitude" type="number" step="any" value="${x.longitude??""}" placeholder="110.9"></label></div><small class="muted">Isi koordinat langsung atau tautan Google Maps yang memuat pin koordinat agar jarak dan peta dapat dihitung.</small><label>Foto penerima BCL<input id="bclPhotoFile" type="file" accept="image/jpeg,image/png,image/webp"></label>${x.photoUrl?`<div class="photo-current">${photoThumb(x.photoUrl,"Foto "+x.name,"bcl-thumb large")}<small class="muted">Klik foto untuk memperbesar. Pilih file baru untuk mengganti.</small></div>`:""}<button id="saveBclBtn" class="btn primary full">Simpan Data BCL</button></form>`);
 bindPhotoZoom();
 $("#bclForm").onsubmit=async e=>{e.preventDefault();const btn=$("#saveBclBtn");btn.disabled=true;btn.textContent="Menyimpan...";setLoading(true,"Menyimpan data BCL...");try{const data=Object.fromEntries(new FormData(e.target));data.status=x.status||"BELUM_DITUGASKAN";data.assignedTo=x.assignedTo||"";data.assignedZmartName=x.assignedZmartName||"";data.photoUrl=x.photoUrl||"";const saved=await saveBcl(data);const file=$("#bclPhotoFile").files?.[0];if(file){if(file.size>8*1024*1024)throw new Error("Ukuran foto maksimal 8 MB.");await uploadBclPhoto({bclId:data.id,photoBase64:await fileAsDataUrl(file)})}await loadAll();renderAll();$("#modal").close();toast("Data BCL tersimpan.");if(!id)showQr(saved?.id||data.id)}catch(err){toast(err.message,"error");btn.disabled=false;btn.textContent="Simpan Data BCL"}finally{setLoading(false)}};
}

function showAssignmentForm(){
  const available=[...bcls].sort((a,b)=>String(a.name||a.id).localeCompare(String(b.name||b.id),"id"));
  const zmarts=users.filter(x=>x.role==="zmart"&&x.active!==false);
  openModal(`<h2>Buat Penugasan</h2><p class="muted">Cari dan pilih satu atau beberapa BCL untuk ditugaskan ke ZMart yang sama.</p>
  <form id="assignmentForm">
    <label>Cari BCL
      <input id="assignmentBclSearch" type="search" placeholder="Ketik nama, ID, kecamatan, atau desa BCL..." autocomplete="off">
    </label>
    <div class="assignment-bcl-toolbar">
      <span id="assignmentBclCount" class="muted">0 BCL dipilih</span>
      <button type="button" class="btn small" id="selectVisibleBcl">Pilih hasil pencarian</button>
      <button type="button" class="btn small ghost" id="clearSelectedBcl">Hapus pilihan</button>
    </div>
    <div id="assignmentBclOptions" class="assignment-bcl-options" role="group" aria-label="Daftar BCL"></div>
    <div id="assignmentBclPreview" class="assignment-preview"></div>
    <label>ZMart<select name="zmartUid" required><option value="">Pilih ZMart</option>${zmarts.map(x=>`<option value="${esc(x.uid)}">${esc(x.name)} — ${esc(x.area||"")}</option>`).join("")}</select></label>
    <label>Nama paket<input name="packageName" value="Paket Sembako BCL"></label>
    <label>Isi paket (pisahkan dengan koma)<textarea name="items">Uang Tunai Rp 100.000, Minyak Fortune 2L, Gula Kemasan 1Kg, Kecap Bangau 265ml, Sedap Kuah isi 5, Frisian Flag 535gr, Sarden 155gr, Sosro Celup isi 30, Roma Kelapa, Sedap Goreng isi 3, Royco isi 2</textarea></label>
    <label>Deadline penyelesaian tugas<input name="deadline" type="datetime-local" required></label>
    <label>Ongkos kirim per km (Rp)<input name="costPerKm" type="number" min="0" step="500" value="2000" required></label>
    <small class="muted">Setiap BCL terpilih akan dibuatkan penugasan tersendiri untuk ZMart yang sama. Jarak dihitung perkiraan garis lurus jika tautan Maps berisi koordinat.</small>
    <button id="saveAssignmentBtn" class="btn primary full" disabled>Buat Penugasan</button>
  </form>`);

  const selected=new Set();
  const search=$("#assignmentBclSearch");
  const options=$("#assignmentBclOptions");
  const preview=$("#assignmentBclPreview");
  const saveBtn=$("#saveAssignmentBtn");

  const updateSelection=()=>{
    const chosen=available.filter(x=>selected.has(String(x.id)));
    $("#assignmentBclCount").textContent=`${chosen.length} BCL dipilih`;
    saveBtn.disabled=chosen.length===0;
    preview.innerHTML=chosen.length
      ? `<div class="verified"><b>✓ ${chosen.length} BCL dipilih</b><div class="assignment-selected-list">${chosen.map(x=>`<div><b>${esc(x.name||x.id)}</b><small>${esc(x.id)} • ${esc(x.district||"-")} • ${esc(x.village||"-")}</small></div>`).join("")}</div></div>`
      : `<p class="muted">Belum ada BCL yang dipilih.</p>`;
  };

  const renderOptions=()=>{
    const term=(search.value||"").trim().toLowerCase();
    const rows=available.filter(x=>[x.id,x.name,x.district,x.village,x.address].join(" ").toLowerCase().includes(term));
    options.innerHTML=rows.map(x=>{
      const id=String(x.id),checked=selected.has(id);
      return `<label class="assignment-bcl-option">
        <input type="checkbox" data-assignment-bcl="${esc(id)}" ${checked?"checked":""}>
        <span><b>${esc(x.name||x.id)}</b><small>${esc(x.id)} • ${esc(x.district||"-")} • ${esc(x.village||"-")}</small></span>
        <span class="muted">${esc(x.status||"BELUM_DITUGASKAN")}</span>
      </label>`;
    }).join("")||`<p class="muted">BCL tidak ditemukan.</p>`;
    qsa("[data-assignment-bcl]").forEach(input=>input.onchange=()=>{
      const id=input.dataset.assignmentBcl;
      if(input.checked)selected.add(id);else selected.delete(id);
      updateSelection();
    });
  };

  search.oninput=renderOptions;
  $("#selectVisibleBcl").onclick=()=>{
    const term=(search.value||"").trim().toLowerCase();
    available.filter(x=>[x.id,x.name,x.district,x.village,x.address].join(" ").toLowerCase().includes(term))
      .forEach(x=>selected.add(String(x.id)));
    renderOptions();updateSelection();
  };
  $("#clearSelectedBcl").onclick=()=>{selected.clear();renderOptions();updateSelection()};
  renderOptions();updateSelection();

  $("#assignmentForm").onsubmit=async e=>{
    e.preventDefault();
    const ids=available.filter(x=>selected.has(String(x.id))).map(x=>x.id);
    if(!ids.length){toast("Pilih minimal satu BCL.","error");return}
    const btn=$("#saveAssignmentBtn");btn.disabled=true;btn.textContent="Menyimpan penugasan...";
    setLoading(true,`Menyimpan ${ids.length} penugasan BCL...`);
    try{
      const f=new FormData(e.target);
      const items=String(f.get("items")||"").split(",").map(x=>({name:x.trim(),checked:false})).filter(x=>x.name);
      const commonData={
        zmartUid:f.get("zmartUid"),
        packageName:f.get("packageName"),
        items,
        deadline:f.get("deadline"),
        costPerKm:Number(f.get("costPerKm")||0)
      };
      for(const bclId of ids) await createAssignment({...commonData,bclId});
      $("#modal").close();await loadAll();renderAll();
      toast(`${ids.length} penugasan BCL berhasil dibuat.`);
    }catch(err){
      toast(err.message||"Gagal membuat penugasan.","error");
      btn.disabled=false;btn.textContent="Buat Penugasan";
    }finally{setLoading(false)}
  };
}
function showSpjForm(){
 const m=$("#deliveryMonth").value;
 if(!m){toast("Pilih bulan terlebih dahulu pada filter Penyaluran.","error");return}
 const rows=deliveries.filter(x=>monthOf(x.createdAt)===m);
 if(!rows.length){toast("Tidak ada penyaluran pada bulan yang dipilih.","error");return}
 const assignmentsById=Object.fromEntries(assignments.map(x=>[x.id,x]));
 openModal(`<h2>Generate SPJ</h2><p class="muted">Periode: <b>${esc(monthLabel(m))}</b> • ${rows.length} penyaluran</p><div class="spj-preview-list">${rows.map((d,i)=>{const a=assignmentsById[d.assignmentId];return `<div class="spj-row"><b>${i+1}. ${esc(d.bclName)}</b><small>${esc(d.bclId)} • ${esc(d.zmartName)} • ${esc(a?.packageName||"Paket BCL")}</small><small>${esc((a?.items||[]).map(it=>it.name).join(", ")||"-")}</small></div>`}).join("")}</div><label>Foto Nota <input id="spjNota" type="file" accept="image/*" capture="environment" required></label><small class="muted">Foto nota akan dimasukkan ke halaman SPJ.</small><button id="generateSpjBtn" class="btn primary full" disabled>🖨️ Generate & Cetak SPJ</button>`);
 const input=$("#spjNota"),btn=$("#generateSpjBtn");let noteData="";
 input.onchange=()=>{const file=input.files?.[0];if(!file){btn.disabled=true;return}const r=new FileReader();r.onload=()=>{noteData=r.result;btn.disabled=false};r.readAsDataURL(file)};
 btn.onclick=()=>printSpj(rows,assignmentsById,m,noteData,"ADMIN / BAZNAS SRAGEN");
}

function printSpj(rows,assignmentsById,m,noteData,actor){
 const w=window.open("","_blank","width=1000,height=800");
 if(!w){toast("Popup diblokir browser. Izinkan popup untuk mencetak SPJ.","error");return}
 const detail=rows.map((d,i)=>{const a=assignmentsById[d.assignmentId]||{};return `<tr><td>${i+1}</td><td>${escapePrint(d.bclId)}<br><b>${escapePrint(d.bclName)}</b><br><small>${escapePrint(d.district||"-")}</small></td><td>${escapePrint(d.zmartName||"-")}</td><td><b>${escapePrint(a.packageName||"Paket BCL")}</b><br>${escapePrint((a.items||[]).map(it=>it.name).join(", ")||"-")}</td><td>${escapePrint(fmtDate(d.createdAt))}</td><td>${d.photoUrl?`<a href="${escapePrint(d.photoUrl)}" target="_blank" rel="noopener"><img class="spj-photo" src="${escapePrint(driveImageUrl(d.photoUrl))}" alt="Foto bukti penyaluran" loading="eager"></a><br><small>Bukti foto penyaluran</small>`:"-"}</td></tr>`}).join("");
 const totalBcl=new Set(rows.map(x=>x.bclId)).size;
 w.document.write(`<!doctype html><html><head><title>SPJ BCL ${escapePrint(monthLabel(m))}</title><style>
 *{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#172b24;margin:0;padding:30px;font-size:12px}h1{font-size:20px;margin:0}.head{text-align:center;border-bottom:3px solid #087f5b;padding-bottom:14px;margin-bottom:18px}.head p{margin:5px 0;color:#5c6e66}.meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:15px}.meta div{border:1px solid #d5e6dd;border-radius:8px;padding:8px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cfdad5;padding:7px;vertical-align:top}th{background:#eaf6f0;font-size:10px}.summary{margin:15px 0;font-weight:700}.spj-photo{width:220px;max-width:100%;height:auto;max-height:280px;object-fit:contain;border:1px solid #d5e6dd;border-radius:8px;background:#f7faf9}.nota{margin-top:25px;border-top:1px solid #cfdad5;padding-top:15px}.nota img{max-width:320px;max-height:420px;display:block;margin-top:8px}.sign{display:grid;grid-template-columns:1fr 1fr;gap:50px;margin-top:55px;text-align:center}.sign p{margin-top:70px;border-top:1px solid #555;padding-top:5px}@media print{body{padding:12mm}.no-print{display:none}}</style></head><body><div class="head"><h1>BERITA ACARA / SPJ PENYALURAN BCL</h1><p>BAZNAS KABUPATEN SRAGEN</p><p>Periode ${escapePrint(monthLabel(m))}</p></div><div class="meta"><div><b>Dibuat oleh</b><br>${escapePrint(actor)}</div><div><b>Jumlah Penyaluran</b><br>${rows.length} penyaluran / ${totalBcl} BCL</div></div><table><thead><tr><th>No</th><th>Data BCL</th><th>ZMart Penyalur</th><th>Barang / Paket</th><th>Tanggal</th><th>Bukti</th></tr></thead><tbody>${detail}</tbody></table><div class="summary">SPJ ini memuat data BCL, barang yang disalurkan, ZMart penyalur, dan bukti penyaluran untuk periode ${escapePrint(monthLabel(m))}.</div><div class="nota"><b>NOTA / BUKTI BELANJA</b>${noteData?`<img src="${noteData}" alt="Nota">`:"<p>Tidak ada foto nota.</p>"}</div><div class="sign"><div>Kepala Pelaksana<p>____________________________</p></div><div>Wakil Bidang 2<p>____________________________</p></div><div>Pelaksana Pendistribusian<p>____________________________</p></div></div><script>window.onload=async()=>{const imgs=[...document.images];await Promise.all(imgs.map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=resolve;img.onerror=resolve;setTimeout(resolve,4000)})));setTimeout(()=>window.print(),250)}<\/script></body></html>`);
 w.document.close();
}

function showUserForm(){
 openModal(`<h2>Tambah ZMart</h2><p class="muted">Akun Firebase Authentication dibuat otomatis. Data profil dan role disimpan di Google Sheet.</p><form id="userForm"><label>Nama ZMart<input name="name" required></label><label>Email<input name="email" type="email" required></label><label>Password awal<input name="password" type="password" minlength="6" required></label><label>Wilayah<input name="area"></label><label>📍 Link Google Maps lokasi ZMart<input name="mapsUrl" type="url" placeholder="https://maps.google.com/..."><small class="muted">Tempel link lokasi gudang/toko ZMart untuk estimasi jarak.</small></label><button id="saveUserBtn" class="btn primary full">Buat akun</button></form>`);
 $("#userForm").onsubmit=async e=>{e.preventDefault();const btn=$("#saveUserBtn");btn.disabled=true;btn.textContent="Membuat akun...";setLoading(true,"Membuat akun ZMart...");const f=new FormData(e.target);let secondary;try{secondary=initializeApp(firebaseConfig,"Secondary-"+Date.now());const sa=getSecondaryAuth(secondary);const cred=await createUserWithEmailAndPassword(sa,f.get("email"),f.get("password"));await saveUserProfile({uid:cred.user.uid,email:f.get("email"),name:f.get("name"),nip:"",jabatan:"ZMart Deliver",role:"zmart",area:f.get("area"),mapsUrl:f.get("mapsUrl"),latitude:f.get("latitude"),longitude:f.get("longitude"),status:"AKTIF"});await secondarySignOut(sa);$("#modal").close();await loadAll();renderUsers();toast("Akun ZMart dibuat dan disimpan di Google Sheet.")}catch(err){toast(err.message,"error");btn.disabled=false;btn.textContent="Buat akun"}finally{setLoading(false)}};
}
