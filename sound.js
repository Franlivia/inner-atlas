(() => {
  const button = document.querySelector('#sound');
  let context, gain, bellTimer;
  let active = false, epoch = 0;
  function chime(now, frequency) {
    for (const [ratio, weight] of [[1, .13], [2.003,.028], [3,.009]]) {
      const tone = context.createOscillator(), envelope = context.createGain();
      tone.frequency.value = frequency * ratio;
      envelope.gain.setValueAtTime(.00001, now);
      envelope.gain.exponentialRampToValueAtTime(weight, now + .8);
      envelope.gain.exponentialRampToValueAtTime(.00001, now + 6);
      tone.connect(envelope).connect(gain); tone.start(now); tone.stop(now + 6.2);
      tone.onended = () => { tone.disconnect(); envelope.disconnect(); };
    }
  }
  function initialize() {
    context = new (window.AudioContext || window.webkitAudioContext)();
    gain = context.createGain(); gain.gain.value = 0; gain.connect(context.destination);
    const buffer = context.createBuffer(1, context.sampleRate * 8, context.sampleRate);
    const samples = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < samples.length; i++) { last = (last + Math.random() * .08 - .04) / 1.025; samples[i] = last; }
    const air = context.createBufferSource(), filter = context.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 690;
    air.buffer = buffer; air.loop = true; air.connect(filter).connect(gain); air.start();
  }
  function label() {
    button.setAttribute('aria-pressed', String(active));
    document.querySelector('#soundLabel').textContent = active ? '关闭声景' : '开启声景';
    button.title = active ? '关闭风与泛音声景' : '播放风与泛音声景';
  }
  button.onclick = async () => {
    const token = ++epoch;
    active = !active; label(); clearInterval(bellTimer);
    try {
      if (!context) initialize();
      if (active) {
        await context.resume(); if (epoch !== token) return;
        gain.gain.setTargetAtTime(.27, context.currentTime, .5);
        const notes = [220, 329.63, 293.66, 246.94, 369.99]; let i = 0;
        const ring = () => chime(context.currentTime + .05, notes[i++ % notes.length]);
        ring(); bellTimer = setInterval(ring, 7300);
      } else {
        gain.gain.setTargetAtTime(0, context.currentTime, .13);
        setTimeout(() => { if (!active && epoch === token) context.suspend().catch(() => {}); }, 900);
      }
    } catch {
      active = false; label();
      window.notify?.('浏览器暂时无法播放声景，请检查声音权限。');
    }
  };
})();
