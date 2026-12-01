/**
 * SEKOLAH CERDAS — Apps Script backend tanpa login (file + tautan).
 *
 * Semua pengunjung dapat melihat, mengunggah, dan menghapus materi.
 * Deploy sebagai Web App: Execute as ME, Who has access ANYONE.
 *
 * Script Properties yang diperlukan:
 *   SPREADSHEET_ID = ID Google Sheets database
 *   DRIVE_FOLDER_ID = ID folder utama sekolah
 *   ALLOWED_ORIGINS = https://project.vercel.app,https://domain-sekolah.sch.id (opsional)
 *   API_SECRET = string rahasia yang sama dengan GAS_API_SECRET di Vercel (disarankan)
 *
 * PERINGATAN: endpoint upload dan delete bersifat publik. Siapa pun yang mengetahui
 * alamat website/API dapat mengunggah file dan menghapus materi. Jangan gunakan
 * untuk dokumen rahasia atau data pribadi. Cadangkan Drive dan Spreadsheet rutin.
 */
const APP = {
  MAX_BYTES: 3 * 1024 * 1024,
  DAILY_UPLOAD_LIMIT: 30,
  ALLOWED_EXT: ["pdf","docx","pptx","jpg","jpeg","png"],
  MIME: {
    pdf: "application/pdf",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png"
  },
  GRADES: ["Kelas 1","Kelas 2","Kelas 3","Kelas 4","Kelas 5","Kelas 6"],
  SUBJECTS: ["Bahasa Indonesia","Matematika","IPAS","Pendidikan Pancasila","Bahasa Inggris","Seni Budaya","PJOK","Agama","Lainnya"],
  KINDS: ["Modul","LKPD","Presentasi","Gambar","Video","Game","Evaluasi"],
  MATERIAL_HEADERS: ["id","title","grade","subject","kind","description","fileName","mimeType","size","driveFileId","url","ownerEmail","ownerName","published","createdAt","updatedAt","sourceType","thumbnailUrl"]
};

function doGet(e) {
  const wantJson = String((e && e.parameter && e.parameter.mode) || "") === "json";
  const obj = {ok:true,data:{message:"SEKOLAH CERDAS API aktif."},requestId:"health"};
  return respond_(obj, wantJson);
}

function doPost(e) {
  const wantJson = String((e && e.parameter && e.parameter.mode) || "") === "json";
  let requestId = "";
  try {
    checkSecret_(e);
    const action = String((e.parameter && e.parameter.action) || "");
    let payload = {};
    try { payload = JSON.parse((e.parameter && e.parameter.payload) || "{}"); }
    catch (_) { throw new Error("Format permintaan tidak valid."); }
    requestId = String(payload.requestId || "");
    validateOrigin_(String(payload.origin || ""));
    let result;
    if (action === "publicList") result = {items:listPublic_()};
    else if (action === "manageList") result = {items:listAllForManagement_()};
    else if (action === "upload") result = uploadMaterial_(payload);
    else if (action === "delete") result = deleteMaterial_(String(payload.id || ""));
    else throw new Error("Aksi tidak dikenal.");
    return respond_({ok:true,data:result,requestId:requestId}, wantJson);
  } catch (err) {
    return respond_({ok:false,error:safeError_(err),requestId:requestId}, wantJson);
  }
}

/** Balas sebagai JSON (untuk proxy) atau HTML bridge (kompatibilitas lama). */
function respond_(obj, json) {
  return json ? jsonOutput_(obj) : bridgeResponse_(obj);
}
function jsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Jika Script Property API_SECRET diisi, pemanggil wajib menyertakan secret yang sama. */
function checkSecret_(e) {
  const secret = PropertiesService.getScriptProperties().getProperty("API_SECRET");
  if (secret && String((e.parameter && e.parameter.secret) || "") !== secret) {
    throw new Error("Akses ditolak.");
  }
}

/** HtmlService iframe bridge with request correlation (legacy). */
function bridgeResponse_(obj) {
  const safe = JSON.stringify(obj).replace(/</g,"\\u003c").replace(/>/g,"\\u003e").replace(/&/g,"\\u0026");
  const html = '<!doctype html><html><body><script>window.top.postMessage('+safe+',"*");</script></body></html>';
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Convenience allowlist check only. The origin value comes from the client and
 * is NOT authentication; public upload/delete remain open by design.
 */
function validateOrigin_(origin) {
  const allowed=(PropertiesService.getScriptProperties().getProperty("ALLOWED_ORIGINS")||"")
    .split(",").map(s=>s.trim()).filter(Boolean);
  if (allowed.length && origin && allowed.indexOf(origin)===-1) {
    throw new Error("Asal permintaan tidak diizinkan.");
  }
}

function uploadMaterial_(p) {
  const sourceType = String(p.sourceType || "file").toLowerCase() === "link" ? "link" : "file";
  const m = {
    title: cleanText_(p.title,100,"Judul"),
    grade: String(p.grade||""),
    subject: String(p.subject||""),
    kind: String(p.kind||""),
    description: cleanText_(p.description||"",500,"Deskripsi",true)
  };
  if (APP.GRADES.indexOf(m.grade)<0) throw new Error("Kelas tidak valid.");
  if (APP.SUBJECTS.indexOf(m.subject)<0) throw new Error("Mata pelajaran tidak valid.");
  if (APP.KINDS.indexOf(m.kind)<0) throw new Error("Jenis materi tidak valid.");
  if (sourceType === "link") return uploadLink_(p, m);
  return uploadFile_(p, m);
}

/** Materi berupa tautan (video/game/link lain): tanpa file Drive. */
function uploadLink_(p, m) {
  const link = safeLink_(p.link);
  const thumbnailUrl = m.kind === "Game" ? optionalLink_(p.thumbnailUrl) : "";
  enforceDailyUploadLimit_();
  const id = Utilities.getUuid();
  const published = Boolean(p.published);
  materialSheet_().appendRow([id,m.title,m.grade,m.subject,m.kind,m.description,"","",0,"",link,"public","Pengunjung",published,new Date(),new Date(),"link",thumbnailUrl]);
  return {id:id,title:m.title,url:link,published:published,sourceType:"link"};
}

/** Materi berupa file yang diunggah ke Google Drive. */
function uploadFile_(p, m) {
  const fileName=safeFileName_(p.fileName);
  const ext=fileName.split(".").pop().toLowerCase();
  if (APP.ALLOWED_EXT.indexOf(ext)<0) throw new Error("Ekstensi file tidak diizinkan.");
  const size=Number(p.size);
  if (!Number.isFinite(size)||size<=0||size>APP.MAX_BYTES) throw new Error("Ukuran file harus 1 byte hingga 3 MB.");
  const base64=String(p.base64||"");
  if (!base64 || base64.length>Math.ceil(APP.MAX_BYTES*4/3)+100) throw new Error("Data file tidak valid atau terlalu besar.");
  const bytes=Utilities.base64Decode(base64);
  if (bytes.length!==size) throw new Error("Ukuran file tidak cocok.");

  enforceDailyUploadLimit_();
  const mime=APP.MIME[ext];
  const blob=Utilities.newBlob(bytes,mime,fileName);
  const folder=DriveApp.getFolderById(requiredProp_("DRIVE_FOLDER_ID"));
  const file=folder.createFile(blob);
  const id=Utilities.getUuid();
  const published=Boolean(p.published);
  try {
    if (published) file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    // Owner fields are retained for compatibility with the existing MATERIALS sheet.
    materialSheet_().appendRow([id,m.title,m.grade,m.subject,m.kind,m.description,fileName,mime,size,file.getId(),file.getUrl(),"public","Pengunjung",published,new Date(),new Date(),"file",""]);
  } catch(err) {
    file.setTrashed(true);
    throw new Error("Penyimpanan/publikasi gagal; file dibatalkan. Periksa izin berbagi Drive sekolah. "+err.message);
  }
  return {id:id,title:m.title,url:file.getUrl(),published:published,sourceType:"file"};
}

/** Maximum 30 uploads per Jakarta calendar day; configurable via DAILY_UPLOAD_LIMIT. */
function enforceDailyUploadLimit_() {
  const props=PropertiesService.getScriptProperties();
  const configured=Number(props.getProperty("DAILY_UPLOAD_LIMIT") || APP.DAILY_UPLOAD_LIMIT);
  const limit=(Number.isFinite(configured) && configured>0) ? Math.floor(configured) : APP.DAILY_UPLOAD_LIMIT;
  const day=Utilities.formatDate(new Date(),"Asia/Jakarta","yyyyMMdd");
  const key="PUBLIC_UPLOAD_COUNT_"+day;
  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const count=Number(props.getProperty(key)||0);
    if (count>=limit) throw new Error("Batas unggah harian ("+limit+" file) telah tercapai. Coba lagi besok.");
    props.setProperty(key,String(count+1));
  } finally {
    lock.releaseLock();
  }
}

function listPublic_() {
  return readMaterials_().filter(x=>x.published===true).map(publicMaterial_);
}
function listAllForManagement_() {
  return readMaterials_().sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).map(x=>({
    id:x.id,title:x.title,grade:x.grade,subject:x.subject,kind:x.kind,description:x.description,
    size:x.size,published:x.published,createdAt:x.createdAt,sourceType:x.sourceType
  }));
}
function deleteMaterial_(id) {
  if (!id) throw new Error("ID materi tidak ditemukan.");
  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh=sheet_("MATERIALS"),values=sh.getDataRange().getValues();
    if (values.length<2) throw new Error("Materi tidak ditemukan.");
    const ix=headerIndex_(values[0]);
    for(let i=1;i<values.length;i++){
      const row=values[i];
      if(String(row[ix.id])===id){
        const fileId=String(row[ix.driveFileId]||"");
        if(fileId) DriveApp.getFileById(fileId).setTrashed(true);
        sh.deleteRow(i+1);
        return {deleted:true};
      }
    }
  } finally {
    lock.releaseLock();
  }
  throw new Error("Materi tidak ditemukan.");
}
function readMaterials_() {
  const sh=sheet_("MATERIALS"),values=sh.getDataRange().getValues();
  if(values.length<2)return [];
  const headers=values.shift(),ix=headerIndex_(headers);
  return values.filter(r=>r[ix.id]).map(r=>({
    id:String(r[ix.id]),title:String(r[ix.title]),grade:String(r[ix.grade]),subject:String(r[ix.subject]),
    kind:String(r[ix.kind]),description:String(r[ix.description]||""),fileName:String(r[ix.fileName]||""),
    mimeType:String(r[ix.mimeType]||""),size:Number(r[ix.size]||0),driveFileId:String(r[ix.driveFileId]||""),
    url:String(r[ix.url]||""),ownerEmail:String(r[ix.ownerEmail]||"").toLowerCase(),
    ownerName:String(r[ix.ownerName]||""),published:r[ix.published]===true||String(r[ix.published]).toLowerCase()==="true",
    createdAt:r[ix.createdAt]||"",updatedAt:r[ix.updatedAt]||"",
    sourceType:String(r[ix.sourceType]||"file")==="link"?"link":"file",
    thumbnailUrl:String(r[ix.thumbnailUrl]||"")
  }));
}
function publicMaterial_(x) {
  return {id:x.id,title:x.title,grade:x.grade,subject:x.subject,kind:x.kind,description:x.description,url:x.url,sourceType:x.sourceType,thumbnailUrl:x.thumbnailUrl};
}
function cleanText_(v,max,label,optional) {
  const s=String(v||"").replace(/[<>]/g,"").trim();
  if(!s&&!optional)throw new Error(label+" wajib diisi.");
  if(s.length>max)throw new Error(label+" terlalu panjang.");
  return s;
}
function safeFileName_(v) {
  const name=String(v||"").replace(/[\\/:*?"<>|#%{}~]/g,"_").trim();
  if(!name||name.length>150)throw new Error("Nama file tidak valid.");
  return name;
}
function safeLink_(v) {
  const s=String(v||"").trim();
  if(!s)throw new Error("URL tautan wajib diisi.");
  if(s.length>500)throw new Error("URL tautan terlalu panjang.");
  if(!/^https?:\/\/[^\s]+$/i.test(s))throw new Error("URL tautan harus diawali http:// atau https://");
  return s;
}
function optionalLink_(v) {
  const s=String(v||"").trim();
  if(!s)return "";
  if(s.length>500)throw new Error("URL thumbnail terlalu panjang.");
  if(!/^https?:\/\/[^\s]+$/i.test(s))throw new Error("URL thumbnail harus diawali http:// atau https://");
  return s;
}
function safeError_(err) {
  const msg=String(err&&err.message||err||"Terjadi kesalahan.");
  return msg.slice(0,350);
}
function requiredProp_(key) {
  const v=PropertiesService.getScriptProperties().getProperty(key);
  if(!v)throw new Error("Script Property "+key+" belum diatur administrator.");
  return v;
}
function sheet_(name) {
  const id=requiredProp_("SPREADSHEET_ID");
  const ss=SpreadsheetApp.openById(id);
  const sh=ss.getSheetByName(name);
  if(!sh)throw new Error("Sheet "+name+" belum dibuat. Jalankan setupSchoolSystem().");
  return sh;
}
/** Buka sheet MATERIALS sekaligus pastikan semua kolom terbaru tersedia. */
function materialSheet_() {
  const ss=SpreadsheetApp.openById(requiredProp_("SPREADSHEET_ID"));
  return ensureSheet_(ss,"MATERIALS",APP.MATERIAL_HEADERS);
}
function headerIndex_(headers) {
  const out={};headers.forEach((h,i)=>out[String(h)]=i);
  return out;
}

/** Run once in Apps Script editor after setting SPREADSHEET_ID and DRIVE_FOLDER_ID. */
function setupSchoolSystem() {
  requiredProp_("SPREADSHEET_ID");requiredProp_("DRIVE_FOLDER_ID");
  const ss=SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID"));
  ensureSheet_(ss,"MATERIALS",APP.MATERIAL_HEADERS);
  SpreadsheetApp.flush();
  Logger.log("SEKOLAH CERDAS siap. Sheet MATERIALS (file + tautan) tersedia.");
}
function ensureSheet_(ss,name,headers) {
  let sh=ss.getSheetByName(name);if(!sh)sh=ss.insertSheet(name);
  if(sh.getLastRow()===0){
    if(sh.getMaxColumns()<headers.length)sh.insertColumnsAfter(sh.getMaxColumns(),headers.length-sh.getMaxColumns());
    sh.getRange(1,1,1,headers.length).setValues([headers]);
  } else {
    const lastCol=sh.getLastColumn();
    const existing=lastCol?sh.getRange(1,1,1,lastCol).getValues()[0].map(String):[];
    const have={};existing.forEach(h=>have[h]=true);
    const missing=headers.filter(h=>!have[h]);
    if(missing.length){
      const targetCol=existing.length+missing.length;
      if(sh.getMaxColumns()<targetCol)sh.insertColumnsAfter(sh.getMaxColumns(),targetCol-sh.getMaxColumns());
      sh.getRange(1,existing.length+1,1,missing.length).setValues([missing]);
    }
  }
  sh.setFrozenRows(1);sh.getRange(1,1,1,Math.max(headers.length,sh.getLastColumn())).setFontWeight("bold");
  return sh;
}
