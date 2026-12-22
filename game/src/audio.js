// Synthesised sound: a little sawtooth engine that follows the player's
// speed, countdown beeps and one-shot jingles. No audio files, and nothing
// starts until the first key press or click (browser autoplay rules).
(function (SP) {
  'use strict';

  function SoundEngine() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
  }

  SoundEngine.prototype.ensure = function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);

    // Engine: saw + sub square through a lowpass, pitch from road speed.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineSub = this.ctx.createOscillator();
    this.engineSub.type = 'square';
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    var subGain = this.ctx.createGain();
    subGain.gain.value = 0.45;
    this.engineOsc.connect(this.engineFilter);
    this.engineSub.connect(subGain);
    subGain.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineSub.start();
  };

  SoundEngine.prototype.engine = function (speedRatio, drifting, racing) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime;
    var freq = 55 + Math.max(0, speedRatio) * 165 + (drifting ? 18 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + speedRatio * 1500, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.055 : 0.0, t, 0.09);
  };

  SoundEngine.prototype.tone = function (freq, seconds, type, volume, slideTo) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime;
    var osc = this.ctx.createOscillator();
    var gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + seconds);
    gain.gain.setValueAtTime(volume || 0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t); osc.stop(t + seconds + 0.02);
  };

  SoundEngine.prototype.noise = function (seconds, volume, filterFreq) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime;
    var frames = Math.floor(this.ctx.sampleRate * seconds);
    var buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    var src = this.ctx.createBufferSource();
    src.buffer = buffer;
    var filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq || 900;
    var gain = this.ctx.createGain();
    gain.gain.value = volume || 0.14;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t);
  };

  SoundEngine.prototype.cue = function (name) {
    if (!this.ctx || this.muted) return;
    if (name === 'count') this.tone(440, 0.16, 'square', 0.12);
    else if (name === 'go') { this.tone(880, 0.42, 'square', 0.15); this.noise(0.3, 0.06, 1400); }
    else if (name === 'coin') { this.tone(1320, 0.09, 'sine', 0.14); this.tone(1760, 0.16, 'sine', 0.1); }
    else if (name === 'item') { this.tone(660, 0.1, 'triangle', 0.16, 990); }
    else if (name === 'boost') this.noise(0.45, 0.16, 1600);
    else if (name === 'drift-boost') { this.noise(0.35, 0.13, 1100); this.tone(520, 0.3, 'sawtooth', 0.06, 1040); }
    else if (name === 'shell') this.tone(980, 0.35, 'sawtooth', 0.07, 380);
    else if (name === 'hit') { this.tone(180, 0.3, 'square', 0.16, 70); this.noise(0.25, 0.14, 500); }
    else if (name === 'lap') { this.tone(784, 0.14, 'triangle', 0.16); this.tone(1046, 0.22, 'triangle', 0.16); }
    else if (name === 'final-lap') { this.tone(659, 0.14, 'triangle', 0.18); this.tone(880, 0.14, 'triangle', 0.18); this.tone(1318, 0.3, 'triangle', 0.18); }
    else if (name === 'finish') {
      var self = this;
      [523, 659, 784, 1046].forEach(function (f, i) {
        setTimeout(function () { self.tone(f, 0.34, 'triangle', 0.18); }, i * 150);
      });
    }
  };

  SoundEngine.prototype.toggleMute = function () {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  };

  SP.audio = { SoundEngine: SoundEngine };
})(window.SP = window.SP || {});
