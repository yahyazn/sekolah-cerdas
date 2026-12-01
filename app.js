/* SEKOLAH CERDAS — frontend tanpa login (via proxy Vercel /api/gas).
   Materi bisa berupa file (Google Drive) atau tautan (video/game/link lain). */
const CONFIG = {
  MAX_FILE_BYTES: 3 * 1024 * 1024
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const state = { publicMaterials: [], allMaterials: [] };

function notify(message, ms=4200) {
  const n=$("#notice"); n.textContent=message; n.classList.add("show");
  setTimeout(()=>n.classList.remove("show"),ms);
}

async function send(action, payload={}) {
  let res;
  try {
    res = await fetch("/api/gas", {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body: JSON.stringify({action, payload})
    });
  } catch (_) {
    throw new Error("Tidak dapat menghubungi server. Periksa koneksi.");
  }
  let data;
  try { data = await res.json(); }
  catch (_) { throw new Error("Respons server tidak valid."); }
  if (!data || data.ok !== true) throw new Error((data && data.error) || "Permintaan gagal.");
  return data.data;
}

function escapeHtml(v){
  return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function safeUrl(v){
  try{const u=new URL(v);return ["https:","http:"].includes(u.protocol)?u.href:"#";}
  catch{return "#";}
}
function youtubeId(url){
  try{
    const u=new URL(url);
    const host=u.hostname.replace(/^www\./,"").toLowerCase();
    if(host==="youtu.be") return (u.pathname.slice(1).split("/")[0]||"");
    if(host==="youtube.com"||host==="m.youtube.com"){
      if(u.pathname==="/watch") return u.searchParams.get("v")||"";
      const m=u.pathname.match(/^\/(shorts|embed|v)\/([^/?]+)/);
      if(m) return m[2];
    }
  }catch(_){}
  return "";
}
function thumbnailFor(m){
  if(m.thumbnailUrl) return safeUrl(m.thumbnailUrl);
  if(m.kind==="Video"){
    const id=youtubeId(m.url||"");
    if(id) return "https://i.ytimg.com/vi/"+encodeURIComponent(id)+"/hqdefault.jpg";
  }
  return "";
}

function renderMaterials(items) {
  const grid=$("#materialsGrid");
  if(!items.length){
    grid.innerHTML='<div class="empty-state">Belum ada materi yang sesuai. Silakan ubah filter pencarian.</div>';
    return;
  }
  const icons={Modul:"📘",LKPD:"📝",Presentasi:"📊",Gambar:"🖼️",Video:"🎬",Game:"🎮",Evaluasi:"✅"};
  grid.innerHTML=items.map(m=>{
    const icon=icons[m.kind]||"📚";
    const thumb=thumbnailFor(m);
    const cover=thumb
      ? `<div class="mcover"><span class="mcover-ico">${icon}</span><img class="mcover-img" src="${escapeHtml(thumb)}" alt="" loading="lazy" onerror="this.remove()"></div>`
      : `<div class="material-icon">${icon}</div>`;
    const tagSource=m.sourceType==="link"?'<span class="tag tag-link">Tautan</span>':"";
    return `<article class="material-card">
      ${cover}
      <h3>${escapeHtml(m.title)}</h3><p>${escapeHtml(m.description||"Materi pembelajaran dari guru.")}</p>
      <div class="tags"><span class="tag">${escapeHtml(m.grade)}</span><span class="tag">${escapeHtml(m.subject)}</span><span class="tag">${escapeHtml(m.kind)}</span>${tagSource}</div>
      <a class="material-link" href="${safeUrl(m.url)}" target="_blank" rel="noopener noreferrer">Buka materi ↗</a>
    </article>`;
  }).join("");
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
      <td>${escapeHtml(m.kind)}</td><td>${m.published?"Publik":"Draft"}</td>
      <td><button class="danger" data-delete="${escapeHtml(m.id)}">Hapus</button></td>
    </tr>`).join("");
    $("#myMaterials").innerHTML=rows
      ?`<table><thead><tr><th>Judul</th><th>Kelas</th><th>Mapel</th><th>Jenis</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${rows}</tbody></table>`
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

function currentMode(){
  const r=$('input[name="sourceType"]:checked');
  return r?r.value:"file";
}
function syncThumbField(){
  const kind=$('select[name="kind"]').value;
  $("#thumbField").hidden = !(kind==="Game" && currentMode()==="link");
}
function syncFormMode(){
  const isLink=currentMode()==="link";
  $("#fileField").hidden=isLink;
  $("#linkField").hidden=!isLink;
  $("#fileInput").required=!isLink;
  $('input[name="link"]').required=isLink;
  syncThumbField();
}
$$('input[name="sourceType"]').forEach(r=>r.addEventListener("change",syncFormMode));
$('select[name="kind"]').addEventListener("change",syncThumbField);

$("#uploadForm").addEventListener("submit",async(e)=>{
  e.preventDefault();
  const btn=$("#uploadBtn"),status=$("#uploadStatus");
  const mode=currentMode();
  const fd=new FormData(e.target);
  const payload={
    title:fd.get("title"),grade:fd.get("grade"),subject:fd.get("subject"),
    kind:fd.get("kind"),description:fd.get("description"),
    published:fd.get("published")==="on",sourceType:mode
  };
  btn.disabled=true;
  try{
    if(mode==="link"){
      payload.link=fd.get("link");
      payload.thumbnailUrl=fd.get("thumbnailUrl")||"";
      status.textContent="Menyimpan tautan…";
    }else{
      const f=$("#fileInput").files[0];
      if(!f){notify("Pilih file terlebih dahulu.");return;}
      if(f.size>CONFIG.MAX_FILE_BYTES){notify("Ukuran file melebihi batas 3 MB.");return;}
      const ext=f.name.split(".").pop().toLowerCase();
      if(!["pdf","docx","pptx","jpg","jpeg","png"].includes(ext)){
        notify("Jenis file tidak diizinkan.");return;
      }
      status.textContent="Membaca file…";
      const base64=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result).split(",")[1]);
        reader.onerror=reject;
        reader.readAsDataURL(f);
      });
      payload.fileName=f.name;
      payload.mimeType=f.type||"application/octet-stream";
      payload.size=f.size;
      payload.base64=base64;
      status.textContent="Mengunggah ke Google Drive sekolah…";
    }
    const r=await send("upload",payload);
    notify("Berhasil disimpan: "+r.title);
    e.target.reset();
    syncFormMode();
    await loadAll();
    await loadPublic();
  }catch(err){
    notify(err.message);status.textContent="Gagal menyimpan.";
  }finally{
    btn.disabled=false;
    if(status.textContent!=="Gagal menyimpan.")status.textContent="";
  }
});

$("#year").textContent=new Date().getFullYear();
syncFormMode();
loadPublic();
loadAll();
