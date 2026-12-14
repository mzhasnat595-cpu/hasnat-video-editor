(() => {
  const $ = id => document.getElementById(id);
  const video = $("video"), canvas = $("overlay"), ctx = canvas.getContext("2d");
  let fileUrl = null, duration = 0, exporting = false;
  const tg = window.Telegram?.WebApp;
  if (tg) { tg.ready(); tg.expand(); }

  const fmt = s => {
    if (!Number.isFinite(s)) return "00:00";
    const m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0");
  };
  function drawOverlay() {
    const w = canvas.width = video.videoWidth || 1280;
    const h = canvas.height = video.videoHeight || 720;
    ctx.clearRect(0,0,w,h);
    const text = $("textInput").value.trim();
    if (!text) return;
    const size = Math.max(24, Math.round(w * .055));
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const y = $("textPosition").value === "top" ? h*.12 :
      $("textPosition").value === "bottom" ? h*.88 : h*.5;
    ctx.lineWidth = Math.max(3,size*.12); ctx.strokeStyle = "rgba(0,0,0,.75)";
    ctx.fillStyle = $("textColor").value;
    ctx.strokeText(text,w/2,y,w*.9); ctx.fillText(text,w/2,y,w*.9);
  }
  function updateLabels() {
    $("startOut").textContent = Number($("startRange").value).toFixed(1)+"s";
    $("endOut").textContent = Number($("endRange").value).toFixed(1)+"s";
    $("timeLabel").textContent = `${fmt(video.currentTime)} / ${fmt(duration)}`;
    $("durationLabel").textContent = duration ? `${fmt(duration)} মোট` : "কোনো ভিডিও নেই";
  }
  function enableControls(on) {
    ["playBtn","stopBtn","startRange","endRange","exportBtn"].forEach(id => $(id).disabled = !on);
  }
  $("videoInput").addEventListener("change", e => {
    const file = e.target.files?.[0]; if (!file) return;
    if (!file.type.startsWith("video/")) { alert("একটি ভিডিও ফাইল নির্বাচন করুন।"); return; }
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    fileUrl = URL.createObjectURL(file); video.src = fileUrl; video.load();
  });
  video.addEventListener("loadedmetadata", () => {
    duration = video.duration;
    if (!Number.isFinite(duration) || duration > 1200) {
      alert("এই সংস্করণে সর্বোচ্চ ২০ মিনিটের ভিডিও নেওয়া যাবে।");
      video.removeAttribute("src"); video.load(); duration = 0; enableControls(false); return;
    }
    $("emptyState").hidden = true;
    $("startRange").max = duration; $("endRange").max = duration;
    $("startRange").value = 0; $("endRange").value = duration;
    enableControls(true); drawOverlay(); updateLabels();
  });
  video.addEventListener("timeupdate", updateLabels);
  video.addEventListener("play", () => $("playBtn").textContent = "Ⅱ বিরতি");
  video.addEventListener("pause", () => $("playBtn").textContent = "▶ চালান");
  $("playBtn").onclick = () => video.paused ? video.play() : video.pause();
  $("stopBtn").onclick = () => { video.pause(); video.currentTime = Number($("startRange").value); };
  $("startRange").oninput = () => {
    const s = Number($("startRange").value), e = Number($("endRange").value);
    if (s >= e) $("endRange").value = Math.min(duration,s+.1);
    video.currentTime = s; updateLabels();
  };
  $("endRange").oninput = () => {
    if (Number($("endRange").value) <= Number($("startRange").value))
      $("startRange").value = Math.max(0,Number($("endRange").value)-.1);
    updateLabels();
  };
  ["textInput","textPosition","textColor"].forEach(id => $(id).addEventListener("input",drawOverlay));

  async function exportVideo() {
    if (exporting) return;
    const start = Number($("startRange").value), end = Number($("endRange").value);
    if (end <= start) { alert("ট্রিমের সময়সীমা ঠিক করুন।"); return; }
    if (!HTMLCanvasElement.prototype.captureStream || !video.captureStream) {
      alert("এই ব্রাউজারে ভিডিও Export সমর্থিত নয়। অন্য সমর্থিত ব্রাউজারে চেষ্টা করুন।"); return;
    }
    const mime = ["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"]
      .find(t => MediaRecorder.isTypeSupported(t));
    if (!mime) { alert("এই ডিভাইসে WebM Export সমর্থিত নয়।"); return; }
    exporting = true; $("exportBtn").disabled = true;
    $("exportStatus").textContent = "Export হচ্ছে—অ্যাপ খোলা রাখুন…";
    const scale = $("resolution").value;
    const sourceW = video.videoWidth, sourceH = video.videoHeight;
    let outW = sourceW, outH = sourceH;
    if (scale !== "original") {
      const target = Number(scale); const ratio = Math.min(1,target/sourceH);
      outW = Math.max(2,Math.round(sourceW*ratio/2)*2);
      outH = Math.max(2,Math.round(sourceH*ratio/2)*2);
    }
    canvas.width = outW; canvas.height = outH;
    const stream = canvas.captureStream(30);
    const videoStream = video.captureStream();
    const audioTracks = videoStream.getAudioTracks();
    audioTracks.forEach(t => stream.addTrack(t));
    const chunks = [];
    const recorder = new MediaRecorder(stream,{mimeType:mime});
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.onerror = () => finishError("Export-এ সমস্যা হয়েছে।");
    recorder.onstop = () => {
      const blob = new Blob(chunks,{type:mime});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href=url; a.download="hasnat-video.webm";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      $("exportStatus").textContent = "Export সম্পন্ন। ফাইলটি Downloads-এ সেভ হয়েছে।";
      cleanup();
    };
    function cleanup(){ stream.getTracks().forEach(t=>t.stop()); video.pause(); exporting=false; $("exportBtn").disabled=false; }
    function finishError(msg){ $("exportStatus").textContent=msg; cleanup(); }
    const draw = () => {
      if (!exporting) return;
      ctx.clearRect(0,0,outW,outH);
      ctx.drawImage(video,0,0,outW,outH);
      const text=$("textInput").value.trim();
      if(text){
        const size=Math.max(24,Math.round(outW*.055));
        ctx.font=`bold ${size}px system-ui,sans-serif`;ctx.textAlign="center";ctx.textBaseline="middle";
        const y=$("textPosition").value==="top"?outH*.12:$("textPosition").value==="bottom"?outH*.88:outH*.5;
        ctx.lineWidth=Math.max(3,size*.12);ctx.strokeStyle="rgba(0,0,0,.75)";ctx.fillStyle=$("textColor").value;
        ctx.strokeText(text,outW/2,y,outW*.9);ctx.fillText(text,outW/2,y,outW*.9);
      }
      if(video.currentTime>=end || video.ended){ video.pause(); recorder.stop(); return; }
      requestAnimationFrame(draw);
    };
    video.pause(); video.currentTime=start;
    video.onseeked = () => {
      video.onseeked=null; recorder.start(500);
      video.play().then(()=>requestAnimationFrame(draw)).catch(()=>finishError("ভিডিও চালু করা যায়নি।"));
    };
  }
  $("exportBtn").onclick = exportVideo;
  enableControls(false);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(()=>{});
  }
})();