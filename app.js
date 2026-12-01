/* SEKOLAH CERDAS — frontend tanpa login.
   Semua pengunjung dapat melihat, mengunggah, dan menghapus materi.
   Isi GAS_URL dengan URL Web App Apps Script yang berakhiran /exec. */
const CONFIG = {
  GAS_URL: "https://script.google.com/macros/s/AKfycbxlKsn0I0MSyvKp1IpJEnngFWc5KPVi7PWWQ594lxBADojMU1FQJZQH3audiiBZVMNpNg/exec",
  MAX_FILE_BYTES: 8 * 1024 * 1024
};

const $ = (s) => document.querySelector(s);
const state = { publicMaterials: [], allMaterials: [], pending: null };
const form = $("#apiForm"), frame = $("#apiFrame");

function notify(message, ms=4200) {
  const n=$("#notice"); n.textContent=message; n.classList.add("show");
  setTimeout(()=>n.classList.remove("show"),ms);
}
function apiReady() {
  if (CONFIG.GAS_URL.startsWith("PASTE_")) {
    notify("Konfigurasi belum lengkap. Isi GAS_URL pada app.js.");
    return false;
  }
  return true;
}
function send(action, payload={}) {
  return new Promise((resolve,reject)=>{
    if (!apiReady()) return reject(new Error("Konfigurasi GAS_URL belum lengkap."));
    const requestId=crypto.randomUUID();
    state.pending={requestId,resolve,reject};
    form.action=CONFIG.GAS_URL;
    form.elements.action.value=action;
    form.elements.payload.value=JSON.stringify({...payload,requestId,origin:window.location.origin});
    form.submit();
    const timeout=setTimeout(()=>{
      if(state.pending?.requestId===requestId){
        state.pending=null;
        reject(new Error("Server tidak merespons. Periksa URL deployment Apps Script dan coba lagi."));
      }
    },90000);
    const oldResolve=resolve;
    state.pending.resolve=(v)=>{clearTimeout(timeout);oldResolve(v);};
  });
}

window.addEventListener("message",(event)=>{
  const data=event.data;
  if(event.source!==frame.contentWindow || !data || data.type!=="SC_API_RESULT" || !state.pending || data.requestId!==state.pending.requestId) return;
  const p=state.pending; state.pending=null;
  if(data.ok) p.resolve(data.data); else p.reject(new Error(data.error||"Permintaan gagal."));
});

function escapeHtml(v){
  return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function safeUrl(v){
  try{const u=new URL(v);return ["https:","http:"].includes(u.protocol)?u.href:"#";}
  catch{return "#";}
}
function renderMaterials(items) {
  const grid=$("#materialsGrid");
  if(!items.length){
    grid.innerHTML='<div class="empty-state">Belum ada materi yang sesuai. Silakan ubah filter pencarian.</div>';
    return;
  }
  const icons={Modul:"📘",LKPD:"📝",Presentasi:"📊",Gambar:"🖼️",Video:"🎬",Evaluasi:"✅"};
  grid.innerHTML=items.map(m=>`<article class="material-card">
    <div class="material-icon">${icons[escapeHtml(m.kind)]||"📚"}</div>
    <h3>${escapeHtml(m.title)}</h3><p>${escapeHtml(m.description||"Materi pembelajaran dari guru.")}</p>
    <div class="tags"><span class="tag">${escapeHtml(m.grade)}</span><span class="tag">${escapeHtml(m.subject)}</span><span class="tag">${escapeHtml(m.kind)}</span></div>
    <a class="material-link" href="${safeUrl(m.url)}" target="_blank" rel="noopener noreferrer">Buka materi ↗</a>
  </article>`).join("");
}
function applyFilters(){
  const q=$("#searchInput").value.toLowerCase(), grade=$("#filterClass").value, subject=$("#filterSubject").value;
  renderMaterials(state.publicMaterials.filter(m=>(!grade||m.grade===grade)&&(!subject||m.subject===subject)&&(`${m.title} ${m.description} ${m.kind}`.toLowerCase().includes(q))));
}
async function loadPublic(){
  $("#materialsGrid").innerHTML='<div class="empty-state">Memuat materi pembelajaran…</div>';
  try{
    const r=await send("publicList");
    state.publicMaterials=r.items||[];
    applyFilters();
  }catch(e){
    $("#materialsGrid").innerHTML='<div class="empty-state">Materi belum dapat dimuat. Periksa konfigurasi portal.</div>';
    console.error(e);
  }
}
async function loadAll(){
  try{
    const r=await send("manageList");
    state.allMaterials=r.items||[];
    $("#statTotal").textContent=state.allMaterials.length;
    $("#statPublished").textContent=state.allMaterials.filter(x=>x.published).length;
    const bytes=state.allMaterials.reduce((a,x)=>a+(Number(x.size)||0),0);
    $("#statStorage").textContent=(bytes/1048576).toFixed(1)+" MB";
    const rows=state.allMaterials.map(m=>`<tr>
      <td>${escapeHtml(m.title)}</td><td>${escapeHtml(m.grade)}</td><td>${escapeHtml(m.subject)}</td>
      <td>${m.published?"Publik":"Draft"}</td>
      <td><button class="danger" data-delete="${escapeHtml(m.id)}">Hapus</button></td>
    </tr>`).join("");
    $("#myMaterials").innerHTML=rows
      ?`<table><thead><tr><th>Judul</th><th>Kelas</th><th>Mapel</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${rows}</tbody></table>`
      :"Belum ada materi yang diunggah.";
    $("#myMaterials").querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",()=>deleteMaterial(b.dataset.delete)));
  }catch(e){
    $("#myMaterials").textContent="Daftar materi belum dapat dimuat.";
    notify(e.message);
  }
}
async function deleteMaterial(id){
  if(!confirm("Hapus materi ini dari katalog dan Google Drive sekolah? Tindakan ini tidak dapat dibatalkan."))return;
  try{
    await send("delete",{id});
    notify("Materi berhasil dihapus.");
    await loadAll();
    await loadPublic();
  }catch(e){notify(e.message);}
}

$("#searchInput").addEventListener("input",applyFilters);
$("#filterClass").addEventListener("change",applyFilters);
$("#filterSubject").addEventListener("change",applyFilters);

$("#uploadForm").addEventListener("submit",async(e)=>{
  e.preventDefault();
  const f=$("#fileInput").files[0]; if(!f)return;
  if(f.size>CONFIG.MAX_FILE_BYTES){notify("Ukuran file melebihi batas 8 MB.");return;}
  const ext=f.name.split(".").pop().toLowerCase();
  if(!["pdf","docx","pptx","jpg","jpeg","png"].includes(ext)){
    notify("Jenis file tidak diizinkan.");return;
  }
  const btn=$("#uploadBtn"),status=$("#uploadStatus");
  btn.disabled=true;status.textContent="Membaca file…";
  try{
    const base64=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result).split(",")[1]);
      reader.onerror=reject;
      reader.readAsDataURL(f);
    });
    const fd=new FormData(e.target);
    const payload={
      title:fd.get("title"),grade:fd.get("grade"),subject:fd.get("subject"),
      kind:fd.get("kind"),description:fd.get("description"),
      published:fd.get("published")==="on",fileName:f.name,
      mimeType:f.type||"application/octet-stream",size:f.size,base64
    };
    status.textContent="Mengunggah ke Google Drive sekolah…";
    const r=await send("upload",payload);
    notify("Unggahan berhasil: "+r.title);
    e.target.reset();
    await loadAll();
    await loadPublic();
  }catch(err){
    notify(err.message);status.textContent="Gagal mengunggah.";
  }finally{
    btn.disabled=false;
    if(status.textContent!=="Gagal mengunggah.")status.textContent="";
  }
});

$("#year").textContent=new Date().getFullYear();
loadPublic();
loadAll();
