/**
 * Realistic Physically-Modeled Motorsport Audio Engine ("Back To The Race")
 * - Firing-order AM-modulated V12 engine roar through dual exhaust formant filters
 * - Automatic 6-speed sequential upshift crackle/pop + throttle-cut blip
 * - Twin-turbo spool whistle + authentic wastegate blow-off flutter on lift-off!
 * - Speed-scaled aerodynamic wind rush & granular tarmac road noise
 * - Surface-aware rubber tire screech & gravel/frost grit
 * - Velocity-scaled metal guardrail crunch/scrape, hollow steel barrel clang vs plastic cone clatter,
 *   heavy suspension landing thud, pressurized nitro ignition whoosh, F1-style countdown beeps,
 *   and clean pneumatic bottle pickup foley — zero generic arcade "bimp/boop" tones!
 */
export class EngineAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;

    // V12 engine stack + combustion pulse modulator
    this.oscCore = null;
    this.oscFifth = null;
    this.oscOct = null;
    this.oscRasp = null;
    this.oscSub = null;
    this.pulseLfo = null;
    this.pulseDepth = null;
    this.engineFilter = null;
    this.formantLow = null;
    this.formantHigh = null;
    this.engineGain = null;
    this.engineWaveShaper = null;

    // Turbo spool
    this.turboOsc = null;
    this.turboFilter = null;
    this.turboGain = null;

    // Shared noise buffers
    this.whiteBuf = null;
    this.brownBuf = null;

    // Continuous loops
    this.driftFilter = null;
    this.driftGain = null;
    this.nitroFilter = null;
    this.nitroGain = null;
    this.windFilter = null;
    this.windGain = null;
    this.roadFilter = null;
    this.roadGain = null;

    // Lazy-initialized pursuit loops (zero idle CPU until first active frame)
    this.empWhineOsc = null;
    this.empWhineOsc2 = null;
    this.empWhineFilter = null;
    this.empWhineGain = null;
    this.sirenOsc = null;
    this.sirenOsc2 = null;
    this.sirenFilter = null;
    this.sirenGain = null;

    // State
    this.muted = false;
    this.started = false;
    this.inMenu = false;
    this.gear = 1;
    this.shiftCutTimer = 0;
    this.rpmDisplay = 0.2;
    this.prevThrottle = 0;
    this.bovCooldown = 0;
    this.bumpCooldown = 0;
    this.crackleTimer = 0;
    this.prevSirenProx = 0;
    this.dopplerSmooth = 1;
    this.lastBushRustleTime = -1;
    this.lastAlarmTime = -1;
    this.lastCoinTime = -1;
  }

  _makeSaturationCurve(amount = 22) {
    const n = 512;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      // Asymmetric tube-like exhaust clip for richer even harmonics
      const y = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
      curve[i] = Math.max(-1, Math.min(1, y + 0.08 * x * x));
    }
    return curve;
  }

  init() {
    if (this.started) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -11;
      comp.knee.value = 16;
      comp.ratio.value = 5.5;
      comp.attack.value = 0.003;
      comp.release.value = 0.14;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);

      // Build shared white & brown (warm rumble) noise buffers
      const len = this.ctx.sampleRate * 2;
      this.whiteBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      this.brownBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const wd = this.whiteBuf.getChannelData(0);
      const bd = this.brownBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        wd[i] = w;
        lastOut = (lastOut + 0.03 * w) / 1.03;
        bd[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
      }

      // V12 Exhaust Saturation & Dual Formant Body Filters
      this.engineWaveShaper = this.ctx.createWaveShaper();
      this.engineWaveShaper.curve = this._makeSaturationCurve(22);
      this.engineWaveShaper.oversample = '2x';

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 460;
      this.engineFilter.Q.value = 3.2;

      this.formantLow = this.ctx.createBiquadFilter();
      this.formantLow.type = 'peaking';
      this.formantLow.frequency.value = 210;
      this.formantLow.Q.value = 2.0;
      this.formantLow.gain.value = 5.5;

      this.formantHigh = this.ctx.createBiquadFilter();
      this.formantHigh.type = 'peaking';
      this.formantHigh.frequency.value = 920;
      this.formantHigh.Q.value = 2.8;
      this.formantHigh.gain.value = 4.0;

      // Subtle combustion firing-order pulse (makes it bark/growl!)
      const pulseGain = this.ctx.createGain();
      pulseGain.gain.value = 0.85;
      this.pulseLfo = this.ctx.createOscillator();
      this.pulseLfo.type = 'triangle';
      this.pulseLfo.frequency.value = 28;
      this.pulseDepth = this.ctx.createGain();
      this.pulseDepth.gain.value = 0.14;
      this.pulseLfo.connect(this.pulseDepth);
      this.pulseDepth.connect(pulseGain.gain);
      this.pulseLfo.start();

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;

      this.oscCore = this.ctx.createOscillator();
      this.oscCore.type = 'sawtooth';
      this.oscCore.frequency.value = 74;

      this.oscFifth = this.ctx.createOscillator();
      this.oscFifth.type = 'sawtooth';
      this.oscFifth.frequency.value = 111;
      const gFifth = this.ctx.createGain();
      gFifth.gain.value = 0.28;

      this.oscOct = this.ctx.createOscillator();
      this.oscOct.type = 'triangle';
      this.oscOct.frequency.value = 148;
      const gOct = this.ctx.createGain();
      gOct.gain.value = 0.44;

      this.oscRasp = this.ctx.createOscillator();
      this.oscRasp.type = 'square';
      this.oscRasp.frequency.value = 222;
      const gRasp = this.ctx.createGain();
      gRasp.gain.value = 0.075;

      this.oscSub = this.ctx.createOscillator();
      this.oscSub.type = 'sine';
      this.oscSub.frequency.value = 37;
      const gSub = this.ctx.createGain();
      gSub.gain.value = 0.58;

      this.oscCore.connect(this.engineWaveShaper);
      this.oscFifth.connect(gFifth); gFifth.connect(this.engineWaveShaper);
      this.oscOct.connect(gOct); gOct.connect(this.engineWaveShaper);
      this.oscRasp.connect(gRasp); gRasp.connect(this.engineWaveShaper);
      this.oscSub.connect(gSub); gSub.connect(this.engineFilter);

      this.engineWaveShaper.connect(this.engineFilter);
      this.engineFilter.connect(this.formantLow);
      this.formantLow.connect(this.formantHigh);
      this.formantHigh.connect(pulseGain);
      pulseGain.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.oscCore.start();
      this.oscFifth.start();
      this.oscOct.start();
      this.oscRasp.start();
      this.oscSub.start();

      // Turbo spool whistle
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 1750;
      this.turboFilter = this.ctx.createBiquadFilter();
      this.turboFilter.type = 'bandpass';
      this.turboFilter.frequency.value = 2600;
      this.turboFilter.Q.value = 3.2;
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboFilter);
      this.turboFilter.connect(this.turboGain);
      this.turboGain.connect(this.masterGain);
      this.turboOsc.start();

      // Surface-aware rubber tire screech loop
      const driftSrc = this.ctx.createBufferSource();
      driftSrc.buffer = this.whiteBuf;
      driftSrc.loop = true;
      this.driftFilter = this.ctx.createBiquadFilter();
      this.driftFilter.type = 'bandpass';
      this.driftFilter.frequency.value = 1520;
      this.driftFilter.Q.value = 8.4;
      this.driftGain = this.ctx.createGain();
      this.driftGain.gain.value = 0;
      driftSrc.connect(this.driftFilter);
      this.driftFilter.connect(this.driftGain);
      this.driftGain.connect(this.masterGain);
      driftSrc.start();

      // Nitro jet turbine roar loop
      const nitroSrc = this.ctx.createBufferSource();
      nitroSrc.buffer = this.brownBuf;
      nitroSrc.loop = true;
      this.nitroFilter = this.ctx.createBiquadFilter();
      this.nitroFilter.type = 'bandpass';
      this.nitroFilter.frequency.value = 620;
      this.nitroFilter.Q.value = 1.25;
      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0;
      nitroSrc.connect(this.nitroFilter);
      this.nitroFilter.connect(this.nitroGain);
      this.nitroGain.connect(this.masterGain);
      nitroSrc.start();

      // Aerodynamic wind rush loop (scales with speed & airtime)
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = this.whiteBuf;
      windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 420;
      this.windFilter.Q.value = 0.7;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();

      // Granular tarmac tire-roll road rumble
      const roadSrc = this.ctx.createBufferSource();
      roadSrc.buffer = this.brownBuf;
      roadSrc.loop = true;
      this.roadFilter = this.ctx.createBiquadFilter();
      this.roadFilter.type = 'lowpass';
      this.roadFilter.frequency.value = 190;
      this.roadGain = this.ctx.createGain();
      this.roadGain.gain.value = 0;
      roadSrc.connect(this.roadFilter);
      this.roadFilter.connect(this.roadGain);
      this.roadGain.connect(this.masterGain);
      roadSrc.start();

      this.started = true;
    } catch {
      // Ignore if Web Audio is blocked
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, now, 0.05);
      if (this.muted) {
        this._silencePursuitLoops(0.03);
      }
    }
    return this.muted;
  }

  _silencePursuitLoops(timeConstant = 0.04) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.empWhineGain) this.empWhineGain.gain.setTargetAtTime(0, now, timeConstant);
    if (this.sirenGain) this.sirenGain.gain.setTargetAtTime(0, now, timeConstant);
  }

  stop() {
    if (!this.started || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, now, 0.03);
    if (this.turboGain) this.turboGain.gain.setTargetAtTime(0, now, 0.03);
    if (this.driftGain) this.driftGain.gain.setTargetAtTime(0, now, 0.03);
    if (this.nitroGain) this.nitroGain.gain.setTargetAtTime(0, now, 0.03);
    if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.03);
    if (this.roadGain) this.roadGain.gain.setTargetAtTime(0, now, 0.03);
    this._silencePursuitLoops(0.02);

    // Tear down lazy pursuit oscillators so zero idle CPU remains between runs
    const stopAndRelease = (osc) => {
      if (!osc) return;
      osc.onended = () => {
        try { osc.disconnect(); } catch {}
      };
      try { osc.stop(now + 0.09); } catch {}
    };
    stopAndRelease(this.empWhineOsc);
    stopAndRelease(this.empWhineOsc2);
    this.empWhineOsc = null;
    this.empWhineOsc2 = null;
    this.empWhineFilter = null;
    this.empWhineGain = null;

    stopAndRelease(this.sirenOsc);
    stopAndRelease(this.sirenOsc2);
    this.sirenOsc = null;
    this.sirenOsc2 = null;
    this.sirenFilter = null;
    this.sirenGain = null;

    this.prevSirenProx = 0;
    this.dopplerSmooth = 1;
  }

  update({
    speedKmh = 0,
    throttle = 0,
    driftAmount = 0,
    nitroTier = 0,
    isAlpine = false,
    airborne = false,
    inMenu = false,
    gear = null,
    dt = 0.016,
  }) {
    if (!this.started || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.inMenu = Boolean(inMenu);
    if (this.bovCooldown > 0) this.bovCooldown -= dt;
    if (this.bumpCooldown > 0) this.bumpCooldown -= dt;

    if (inMenu) {
      // Warm idling V12 purr in the Garage showroom
      this.oscCore.frequency.setTargetAtTime(52, now, 0.08);
      this.oscFifth.frequency.setTargetAtTime(78, now, 0.08);
      this.oscOct.frequency.setTargetAtTime(104, now, 0.08);
      this.oscRasp.frequency.setTargetAtTime(156, now, 0.08);
      this.oscSub.frequency.setTargetAtTime(26, now, 0.08);
      this.pulseLfo.frequency.setTargetAtTime(18, now, 0.1);
      this.engineFilter.frequency.setTargetAtTime(230, now, 0.12);
      this.engineGain.gain.setTargetAtTime(0.03, now, 0.12);
      this.turboGain.gain.setTargetAtTime(0, now, 0.1);
      this.driftGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.08);
      this.windGain.gain.setTargetAtTime(0, now, 0.1);
      this.roadGain.gain.setTargetAtTime(0, now, 0.1);
      this._silencePursuitLoops(0.05);
      return;
    }

    const absSpeed = Math.abs(speedKmh);
    const isReverse = gear === -1;
    let rpmNorm = 0.2;
    let shiftDip = 1.0;

    if (isReverse) {
      // Graceful Reverse gear: low-end engine hum + subtle straight-cut electric reverse whine
      this.gear = -1;
      const revNorm = Math.min(1, absSpeed / 70);
      rpmNorm = Math.min(1, 0.16 + revNorm * 0.72);
      this.rpmDisplay = rpmNorm;
      this.prevThrottle = throttle;

      const baseFreq = 54 + rpmNorm * 112;
      this.oscCore.frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.oscFifth.frequency.setTargetAtTime(baseFreq * 1.498, now, 0.04);
      this.oscOct.frequency.setTargetAtTime(baseFreq * 2.004, now, 0.04);
      this.oscRasp.frequency.setTargetAtTime(baseFreq * 3.01, now, 0.04);
      this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.045);
      this.pulseLfo.frequency.setTargetAtTime(20 + rpmNorm * 32, now, 0.05);

      const filterCutoff = 300 + rpmNorm * 950 + throttle * 420;
      this.engineFilter.frequency.setTargetAtTime(filterCutoff, now, 0.05);
      this.formantHigh.frequency.setTargetAtTime(680 + rpmNorm * 360, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.055 + throttle * 0.095 + rpmNorm * 0.06, now, 0.04);

      // Subtle straight-cut / electric reverse gearbox whine
      const revWhineFreq = 640 + revNorm * 1180;
      const revWhineVol = absSpeed > 1 ? Math.min(0.052, 0.014 + revNorm * 0.036) : 0;
      this.turboOsc.frequency.setTargetAtTime(revWhineFreq, now, 0.045);
      this.turboFilter.frequency.setTargetAtTime(revWhineFreq * 1.05, now, 0.045);
      this.turboFilter.Q.setTargetAtTime(4.2, now, 0.05);
      this.turboGain.gain.setTargetAtTime(revWhineVol, now, 0.05);
    } else {
      // 6-speed sequential gearbox thresholds
      const thresholds = [0, 72, 128, 186, 246, 308, 415];
      let targetGear = 1;
      for (let g = 1; g <= 6; g++) {
        if (absSpeed >= thresholds[g - 1] - (g > 1 ? 8 : 0)) {
          targetGear = g;
        }
      }
      if (this.gear >= 1) {
        if (targetGear > this.gear && throttle > 0.2) {
          this.shiftCutTimer = 0.08;
          this._playShiftCrack(true);
        } else if (targetGear < this.gear && absSpeed > 60) {
          this._playShiftCrack(false);
        }
      }
      this.gear = targetGear;

      const gMin = thresholds[this.gear - 1];
      const gMax = thresholds[this.gear];
      const rawRpm = Math.max(0, Math.min(1.08, (absSpeed - gMin) / Math.max(1, gMax - gMin)));
      rpmNorm = Math.min(1, airborne ? Math.min(1, this.rpmDisplay + dt * 1.45) : 0.18 + rawRpm * 0.82);
      this.rpmDisplay = rpmNorm;

      // Trigger authentic turbo wastegate blow-off flutter on sudden lift-off at high speed
      if (this.prevThrottle > 0.5 && throttle < 0.2 && absSpeed > 95 && this.bovCooldown <= 0) {
        this._playBlowOffFlutter();
        this.bovCooldown = 1.1;
      }
      // Exhaust overrun burble/crackle on deceleration
      if (throttle < 0.15 && absSpeed > 75 && !airborne) {
        this.crackleTimer -= dt;
        if (this.crackleTimer <= 0) {
          this._playExhaustCrackle();
          this.crackleTimer = 0.09 + Math.random() * 0.14;
        }
      }
      this.prevThrottle = throttle;

      if (this.shiftCutTimer > 0) this.shiftCutTimer -= dt;
      shiftDip = this.shiftCutTimer > 0 ? 0.52 : 1.0;

      // V12 scream + combustion pulse frequency
      const baseFreq = (58 + rpmNorm * 172 + (this.gear - 1) * 14 + nitroTier * 15) * (shiftDip * 0.22 + 0.78);
      this.oscCore.frequency.setTargetAtTime(baseFreq, now, 0.03);
      this.oscFifth.frequency.setTargetAtTime(baseFreq * 1.498, now, 0.03);
      this.oscOct.frequency.setTargetAtTime(baseFreq * 2.004, now, 0.03);
      this.oscRasp.frequency.setTargetAtTime(baseFreq * 3.01, now, 0.03);
      this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.035);
      this.pulseLfo.frequency.setTargetAtTime(22 + rpmNorm * 58, now, 0.05);

      const filterCutoff = 340 + rpmNorm * 1850 + throttle * 780 + nitroTier * 520;
      this.engineFilter.frequency.setTargetAtTime(filterCutoff, now, 0.045);
      this.formantHigh.frequency.setTargetAtTime(760 + rpmNorm * 680, now, 0.06);

      const engVol = (0.06 + throttle * 0.14 + rpmNorm * 0.095 + (nitroTier > 0 ? 0.04 : 0)) * shiftDip;
      this.engineGain.gain.setTargetAtTime(engVol, now, 0.03);

      // Turbo spool whine
      const turboFreq = 1550 + rpmNorm * 2350 + nitroTier * 720;
      const turboVol = throttle > 0.15 || nitroTier > 0 ? Math.min(0.05, rpmNorm * 0.022 + nitroTier * 0.011) : 0;
      this.turboOsc.frequency.setTargetAtTime(turboFreq, now, 0.055);
      this.turboFilter.frequency.setTargetAtTime(turboFreq * 1.08, now, 0.055);
      this.turboFilter.Q.setTargetAtTime(3.2, now, 0.055);
      this.turboGain.gain.setTargetAtTime(turboVol, now, 0.065);
    }

    // Surface-aware rubber tire screech
    const dTarget = airborne ? 0 : Math.min(0.22, driftAmount * 0.22);
    this.driftGain.gain.setTargetAtTime(dTarget, now, 0.035);
    this.driftFilter.frequency.setTargetAtTime(
      (isAlpine ? 1920 : 1460) + driftAmount * 650,
      now,
      0.045
    );
    this.driftFilter.Q.setTargetAtTime(isAlpine ? 5.2 : 8.8, now, 0.06);

    // Nitro turbine roar
    const nVol = nitroTier === 3 ? 0.30 : nitroTier === 2 ? 0.22 : nitroTier === 1 ? 0.14 : 0;
    const nFreq = nitroTier === 3 ? 1080 : nitroTier === 2 ? 840 : 560;
    this.nitroGain.gain.setTargetAtTime(nVol, now, 0.05);
    this.nitroFilter.frequency.setTargetAtTime(nFreq, now, 0.06);

    // Aerodynamic wind rush
    const speedNorm = Math.min(1, absSpeed / 320);
    this.windGain.gain.setTargetAtTime(speedNorm * (airborne ? 0.14 : 0.075), now, 0.08);
    this.windFilter.frequency.setTargetAtTime(280 + speedNorm * 1150, now, 0.08);

    // Road tarmac tire-roll texture rumble
    this.roadGain.gain.setTargetAtTime(airborne ? 0 : speedNorm * 0.095, now, 0.06);
    this.roadFilter.frequency.setTargetAtTime(140 + speedNorm * (isAlpine ? 260 : 180), now, 0.06);
  }

  _playShiftCrack(isUpshift) {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isUpshift ? 360 : 280, now);
    bp.Q.value = 1.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isUpshift ? 0.22 : 0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(bp); bp.connect(g); g.connect(this.masterGain);
    src.start(now); src.stop(now + 0.095);

    // Crisp mechanical paddle-shift click
    const click = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(1600, now);
    click.frequency.exponentialRampToValueAtTime(420, now + 0.018);
    cg.gain.setValueAtTime(0.055, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    click.connect(cg); cg.connect(this.masterGain);
    click.start(now); click.stop(now + 0.025);
  }

  _playBlowOffFlutter() {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    const now = this.ctx.currentTime;
    // Authentic 3-pulse wastegate flutter ("stu-tu-tu")
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.068;
      const src = this.ctx.createBufferSource();
      src.buffer = this.whiteBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400 - i * 280, t);
      bp.Q.value = 3.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.095 - i * 0.022, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(bp); bp.connect(g); g.connect(this.masterGain);
      src.start(t); src.stop(t + 0.065);
    }
  }

  _playExhaustCrackle() {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 260 + Math.random() * 240;
    bp.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08 + Math.random() * 0.05, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    src.connect(bp); bp.connect(g); g.connect(this.masterGain);
    src.start(now); src.stop(now + 0.06);
  }

  playNitroIgnite(tier = 1) {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    const now = this.ctx.currentTime;
    // Pressurized purge hiss + deep turbine ignition thump
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(tier === 3 ? 320 : 1800, now);
    bp.frequency.exponentialRampToValueAtTime(tier === 3 ? 2800 : 620, now + 0.24);
    bp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(tier === 3 ? 0.34 : 0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(bp); bp.connect(g); g.connect(this.masterGain);
    src.start(now); src.stop(now + 0.30);

    // Sub-bass shockwave boom
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(tier === 3 ? 135 : 95, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + (tier === 3 ? 0.34 : 0.18));
    sg.gain.setValueAtTime(tier === 3 ? 0.38 : 0.22, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    sub.connect(sg); sg.connect(this.masterGain);
    sub.start(now); sub.stop(now + 0.38);
  }

  playLanding(intensity = 0.7) {
    if (!this.started || !this.ctx || this.muted || !this.brownBuf) return;
    const now = this.ctx.currentTime;
    // Heavy hydraulic suspension thud + short tire chirp
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(92, now);
    thud.frequency.exponentialRampToValueAtTime(30, now + 0.15);
    tg.gain.setValueAtTime(Math.min(0.35, 0.20 + intensity * 0.18), now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thud.connect(tg); tg.connect(this.masterGain);
    thud.start(now); thud.stop(now + 0.2);

    const chirp = this.ctx.createBufferSource();
    chirp.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1650;
    bp.Q.value = 7.0;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.11, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    chirp.connect(bp); bp.connect(cg); cg.connect(this.masterGain);
    chirp.start(now); chirp.stop(now + 0.09);
  }

  playSmash(isBarrel = false) {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    const now = this.ctx.currentTime;
    // Burst crunch noise
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isBarrel ? 980 : 1650, now);
    bp.frequency.exponentialRampToValueAtTime(isBarrel ? 280 : 540, now + (isBarrel ? 0.24 : 0.12));
    bp.Q.value = isBarrel ? 3.2 : 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isBarrel ? 0.28 : 0.20, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isBarrel ? 0.26 : 0.14));
    src.connect(bp); bp.connect(g); g.connect(this.masterGain);
    src.start(now); src.stop(now + 0.28);

    if (isBarrel) {
      // Hollow metallic oil-drum ring!
      [215, 342, 518].forEach((f, idx) => {
        const ring = this.ctx.createOscillator();
        const rg = this.ctx.createGain();
        ring.type = 'triangle';
        ring.frequency.setValueAtTime(f + Math.random() * 18, now);
        ring.frequency.exponentialRampToValueAtTime(f * 0.86, now + 0.22);
        rg.gain.setValueAtTime(0.11 / (idx + 1), now);
        rg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        ring.connect(rg); rg.connect(this.masterGain);
        ring.start(now); ring.stop(now + 0.25);
      });
    } else {
      // Light hollow plastic cone double-skitter
      const pop = this.ctx.createOscillator();
      const pg = this.ctx.createGain();
      pop.type = 'triangle';
      pop.frequency.setValueAtTime(280 + Math.random() * 80, now);
      pop.frequency.exponentialRampToValueAtTime(110, now + 0.08);
      pg.gain.setValueAtTime(0.15, now);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      pop.connect(pg); pg.connect(this.masterGain);
      pop.start(now); pop.stop(now + 0.1);
    }
  }

  playBump(intensity = 0.65) {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    if (this.bumpCooldown > 0) return;
    this.bumpCooldown = 0.14;
    const now = this.ctx.currentTime;
    const v = Math.max(0.25, Math.min(1.0, intensity));

    // Metallic body crunch / scrape noise
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(840 + Math.random() * 320, now);
    bp.frequency.exponentialRampToValueAtTime(210, now + 0.19);
    bp.Q.value = 1.9;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.28 * v, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(bp); bp.connect(ng); ng.connect(this.masterGain);
    src.start(now); src.stop(now + 0.24);

    // Damped chassis thump
    const th = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    th.type = 'sine';
    th.frequency.setValueAtTime(98, now);
    th.frequency.exponentialRampToValueAtTime(28, now + 0.14);
    tg.gain.setValueAtTime(0.30 * v, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    th.connect(tg); tg.connect(this.masterGain);
    th.start(now); th.stop(now + 0.17);
  }

  playKnockdown() {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    const now = this.ctx.currentTime;
    // Heavy steel crunch + cinematic sub-bass drop
    this.playBump(1.0);
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.42);
    sg.gain.setValueAtTime(0.42, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    sub.connect(sg); sg.connect(this.masterGain);
    sub.start(now); sub.stop(now + 0.48);
  }

  playPickup(isGold = false) {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    const now = this.ctx.currentTime;
    // Crisp pneumatic valve snap + metallic harmonic ping
    const p1 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    p1.type = 'triangle';
    p1.frequency.setValueAtTime(isGold ? 980 : 720, now);
    p1.frequency.setValueAtTime(isGold ? 1320 : 960, now + 0.045);
    g1.gain.setValueAtTime(0.11, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    p1.connect(g1); g1.connect(this.masterGain);
    p1.start(now); p1.stop(now + 0.18);
  }

  playCountdown(isGo = false) {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.value = isGo ? 880 : 440;
    const dur = isGo ? 0.34 : 0.14;
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    o.connect(g); g.connect(this.masterGain);
    o.start(now); o.stop(now + dur + 0.02);
  }

  playChime(freq = 660, duration = 0.18) {
    // Kept clean & subtle for backward compatibility with UI events
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    o.connect(g); g.connect(this.masterGain);
    o.start(now); o.stop(now + duration + 0.02);
  }

  playEmpShock() {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    const now = this.ctx.currentTime;

    // Heavy sub-bass capacitor discharge dump (130 -> 30 Hz)
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(130, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 0.38);
    subGain.gain.setValueAtTime(0.42, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    sub.connect(subGain); subGain.connect(this.masterGain);
    sub.start(now); sub.stop(now + 0.46);

    // Resonant low-mid magnetic thump body
    const body = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(192, now);
    body.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    bodyGain.gain.setValueAtTime(0.18, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    body.connect(bodyGain); bodyGain.connect(this.masterGain);
    body.start(now); body.stop(now + 0.28);

    // High-voltage arc discharge sweep
    const arc = this.ctx.createOscillator();
    const arcFilter = this.ctx.createBiquadFilter();
    const arcGain = this.ctx.createGain();
    arc.type = 'sawtooth';
    arc.frequency.setValueAtTime(1180, now);
    arc.frequency.exponentialRampToValueAtTime(190, now + 0.22);
    arcFilter.type = 'bandpass';
    arcFilter.frequency.setValueAtTime(3400, now);
    arcFilter.frequency.exponentialRampToValueAtTime(620, now + 0.22);
    arcFilter.Q.value = 3.4;
    arcGain.gain.setValueAtTime(0.14, now);
    arcGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    arc.connect(arcFilter); arcFilter.connect(arcGain); arcGain.connect(this.masterGain);
    arc.start(now); arc.stop(now + 0.26);

    // Crackling filtered electric snap bursts across chassis
    const offsets = [0.0, 0.032, 0.074, 0.118, 0.176, 0.252];
    offsets.forEach((off, i) => {
      const t = now + off + Math.random() * 0.012;
      const dur = 0.018 + Math.random() * 0.018;
      const src = this.ctx.createBufferSource();
      src.buffer = this.whiteBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200 + Math.random() * 3000, t);
      bp.Q.value = 3.2 + Math.random() * 2.4;
      const g = this.ctx.createGain();
      const amp = Math.max(0.06, 0.22 - i * 0.024);
      g.gain.setValueAtTime(amp, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(bp); bp.connect(g); g.connect(this.masterGain);
      src.start(t); src.stop(t + dur + 0.01);
    });
  }

  updateEmpWhine(intensity01 = 0) {
    if (!this.started || !this.ctx) return;
    const now = this.ctx.currentTime;
    const k = Math.max(0, Math.min(1, intensity01 || 0));

    if (k <= 0.02 || this.muted || this.inMenu) {
      if (this.empWhineGain) {
        this.empWhineGain.gain.setTargetAtTime(0, now, 0.04);
      }
      return;
    }

    // Lazy-create high-voltage coil whine graph on first active call
    if (!this.empWhineOsc) {
      this.empWhineOsc = this.ctx.createOscillator();
      this.empWhineOsc.type = 'sawtooth';
      this.empWhineOsc.frequency.value = 420;

      this.empWhineOsc2 = this.ctx.createOscillator();
      this.empWhineOsc2.type = 'sine';
      this.empWhineOsc2.frequency.value = 844;
      const harmGain = this.ctx.createGain();
      harmGain.gain.value = 0.26;

      this.empWhineFilter = this.ctx.createBiquadFilter();
      this.empWhineFilter.type = 'bandpass';
      this.empWhineFilter.frequency.value = 480;
      this.empWhineFilter.Q.value = 3.8;

      this.empWhineGain = this.ctx.createGain();
      this.empWhineGain.gain.value = 0;

      this.empWhineOsc.connect(this.empWhineFilter);
      this.empWhineOsc2.connect(harmGain);
      harmGain.connect(this.empWhineFilter);
      this.empWhineFilter.connect(this.empWhineGain);
      this.empWhineGain.connect(this.masterGain);

      this.empWhineOsc.start();
      this.empWhineOsc2.start();
    }

    const freq = 420 + k * (1650 - 420);
    const vol = 0.015 + k * k * 0.095;
    this.empWhineOsc.frequency.setTargetAtTime(freq, now, 0.035);
    this.empWhineOsc2.frequency.setTargetAtTime(freq * 2.01, now, 0.035);
    this.empWhineFilter.frequency.setTargetAtTime(freq * 1.12, now, 0.04);
    this.empWhineGain.gain.setTargetAtTime(vol, now, 0.04);
  }

  playCryoFreeze() {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    const now = this.ctx.currentTime;

    // Cold rushing liquid-nitrogen / frost air sweep
    const rush = this.ctx.createBufferSource();
    rush.buffer = this.whiteBuf;
    const rushFilter = this.ctx.createBiquadFilter();
    rushFilter.type = 'bandpass';
    rushFilter.frequency.setValueAtTime(5200, now);
    rushFilter.frequency.exponentialRampToValueAtTime(860, now + 0.52);
    rushFilter.Q.value = 1.7;
    const rushGain = this.ctx.createGain();
    rushGain.gain.setValueAtTime(0.001, now);
    rushGain.gain.linearRampToValueAtTime(0.24, now + 0.035);
    rushGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    rush.connect(rushFilter); rushFilter.connect(rushGain); rushGain.connect(this.masterGain);
    rush.start(now); rush.stop(now + 0.62);

    // Sharp crystalline ice fracture high-band transients
    const freqs = [2840, 3690, 4420, 5180, 5940, 6520];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.036 + Math.random() * 0.018;
      const dur = 0.075 + Math.random() * 0.07;

      const ping = this.ctx.createOscillator();
      const pg = this.ctx.createGain();
      ping.type = idx % 2 === 0 ? 'sine' : 'triangle';
      ping.frequency.setValueAtTime(f + (Math.random() - 0.5) * 180, t);
      ping.frequency.exponentialRampToValueAtTime(f * 0.96, t + dur);
      pg.gain.setValueAtTime(0.055 - idx * 0.006, t);
      pg.gain.exponentialRampToValueAtTime(0.001, t + dur);
      ping.connect(pg); pg.connect(this.masterGain);
      ping.start(t); ping.stop(t + dur + 0.015);

      const crack = this.ctx.createBufferSource();
      crack.buffer = this.whiteBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(4200 + Math.random() * 1400, t);
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.085, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
      crack.connect(hp); hp.connect(cg); cg.connect(this.masterGain);
      crack.start(t); crack.stop(t + 0.04);
    });

    // Subtle brittle suspension lock thud
    const lock = this.ctx.createOscillator();
    const lg = this.ctx.createGain();
    lock.type = 'triangle';
    lock.frequency.setValueAtTime(112, now);
    lock.frequency.exponentialRampToValueAtTime(46, now + 0.16);
    lg.gain.setValueAtTime(0.16, now);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    lock.connect(lg); lg.connect(this.masterGain);
    lock.start(now); lock.stop(now + 0.2);
  }

  playBushRustle() {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    const now = this.ctx.currentTime;
    // Rate-limit so brushing through foliage clusters never spams
    if (now - this.lastBushRustleTime < 0.22) return;
    this.lastBushRustleTime = now;

    // Overlapping soft organic bandpass leaf-brush bursts
    const bursts = 2 + (Math.random() > 0.45 ? 1 : 0);
    for (let i = 0; i < bursts; i++) {
      const t = now + i * (0.045 + Math.random() * 0.03);
      const dur = 0.12 + Math.random() * 0.08;
      const src = this.ctx.createBufferSource();
      src.buffer = this.whiteBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const baseF = 820 + Math.random() * 1280;
      bp.frequency.setValueAtTime(baseF, t);
      bp.frequency.exponentialRampToValueAtTime(baseF * (0.72 + Math.random() * 0.22), t + dur);
      bp.Q.value = 1.35 + Math.random() * 0.75;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.055 + Math.random() * 0.03, t + 0.022);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(bp); bp.connect(g); g.connect(this.masterGain);
      src.start(t); src.stop(t + dur + 0.015);
    }
  }

  playPrisonAlarm() {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastAlarmTime < 0.78) return;
    this.lastAlarmTime = now;

    // Realistic resonant metallic compound klaxon dual-tone pulse
    for (let p = 0; p < 2; p++) {
      const t = now + p * 0.36;
      const dur = 0.28;

      const hornFilter = this.ctx.createBiquadFilter();
      hornFilter.type = 'bandpass';
      hornFilter.frequency.setValueAtTime(1180, t);
      hornFilter.Q.value = 2.4;

      const hornGain = this.ctx.createGain();
      hornGain.gain.setValueAtTime(0.001, t);
      hornGain.gain.linearRampToValueAtTime(0.16, t + 0.032);
      hornGain.gain.setValueAtTime(0.145, t + dur - 0.06);
      hornGain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.08);

      [420, 565].forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(f * 0.94, t);
        osc.frequency.exponentialRampToValueAtTime(f, t + 0.055);
        osc.frequency.setValueAtTime(f, t + dur - 0.04);
        osc.frequency.exponentialRampToValueAtTime(f * 0.91, t + dur + 0.07);
        osc.connect(hornFilter);
        osc.start(t);
        osc.stop(t + dur + 0.1);
      });

      hornFilter.connect(hornGain);
      hornGain.connect(this.masterGain);
    }
  }

  playLightsClick() {
    if (!this.started || !this.ctx || this.muted || !this.whiteBuf) return;
    const now = this.ctx.currentTime;

    // Tactile mechanical relay snap transient
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2450, now);
    bp.Q.value = 2.8;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.14, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.014);
    src.connect(bp); bp.connect(ng); ng.connect(this.masterGain);
    src.start(now); src.stop(now + 0.018);

    // Primary rocker contact click
    const c1 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    c1.type = 'square';
    c1.frequency.setValueAtTime(1380, now);
    c1.frequency.exponentialRampToValueAtTime(360, now + 0.011);
    g1.gain.setValueAtTime(0.06, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.014);
    c1.connect(g1); g1.connect(this.masterGain);
    c1.start(now); c1.stop(now + 0.018);

    // Secondary latch tick
    const t2 = now + 0.026;
    const c2 = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    c2.type = 'triangle';
    c2.frequency.setValueAtTime(980, t2);
    c2.frequency.exponentialRampToValueAtTime(310, t2 + 0.012);
    g2.gain.setValueAtTime(0.04, t2);
    g2.gain.exponentialRampToValueAtTime(0.001, t2 + 0.016);
    c2.connect(g2); g2.connect(this.masterGain);
    c2.start(t2); c2.stop(t2 + 0.02);
  }

  playCoinTick() {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCoinTime < 0.045) return;
    this.lastCoinTime = now;

    // Tiny crisp metallic coin chime at ultra-subtle volume
    const fBase = 1860 + Math.random() * 55;
    const o1 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(fBase, now);
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime(0.028, now + 0.003);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    o1.connect(g1); g1.connect(this.masterGain);
    o1.start(now); o1.stop(now + 0.105);

    const o2 = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(fBase * 2.0, now);
    g2.gain.setValueAtTime(0.001, now);
    g2.gain.linearRampToValueAtTime(0.011, now + 0.002);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    o2.connect(g2); g2.connect(this.masterGain);
    o2.start(now); o2.stop(now + 0.065);
  }

  playPerkChime() {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    // Warm A-major triad harmonic swell
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(2800, now + 0.22);
    lp.connect(this.masterGain);

    const notes = [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.038;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = idx === 1 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.052 - idx * 0.006, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
      o.connect(g); g.connect(lp);
      o.start(t); o.stop(t + 0.62);
    });
  }

  updateSiren(proximity01 = 0, time = 0) {
    if (!this.started || !this.ctx) return;
    const now = this.ctx.currentTime;
    const p = Math.max(0, Math.min(1, proximity01 || 0));

    if (p <= 0.02 || this.muted || this.inMenu) {
      if (this.sirenGain) {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.06);
      }
      this.prevSirenProx = p;
      this.dopplerSmooth = 1;
      return;
    }

    // Lazy-create distant Doppler-modulated interceptor siren on first active frame
    if (!this.sirenOsc) {
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'sawtooth';
      this.sirenOsc.frequency.value = 670;

      this.sirenOsc2 = this.ctx.createOscillator();
      this.sirenOsc2.type = 'triangle';
      this.sirenOsc2.frequency.value = 674;
      const chorusGain = this.ctx.createGain();
      chorusGain.gain.value = 0.45;

      this.sirenFilter = this.ctx.createBiquadFilter();
      this.sirenFilter.type = 'lowpass';
      this.sirenFilter.frequency.value = 520;
      this.sirenFilter.Q.value = 1.6;

      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;

      this.sirenOsc.connect(this.sirenFilter);
      this.sirenOsc2.connect(chorusGain);
      chorusGain.connect(this.sirenFilter);
      this.sirenFilter.connect(this.sirenGain);
      this.sirenGain.connect(this.masterGain);

      this.sirenOsc.start();
      this.sirenOsc2.start();
    }

    // Smooth Doppler pitch bias based on closing/receding proximity delta
    const dp = this.prevSirenProx > 0.02 ? p - this.prevSirenProx : 0;
    this.prevSirenProx = p;
    const rawDoppler = Math.max(0.93, Math.min(1.07, 1 + dp * 1.8));
    this.dopplerSmooth += (rawDoppler - this.dopplerSmooth) * 0.14;

    const t = Number.isFinite(time) ? time : now;
    // Two-tone interceptor hi-lo alternation with slight harmonic motion
    const hiLo = Math.sin(t * Math.PI * 2.4) >= 0 ? 885 : 665;
    const freq = hiLo * this.dopplerSmooth;

    this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.024);
    this.sirenOsc2.frequency.setTargetAtTime(freq * 1.006, now, 0.024);

    // Distance low-pass sweep: muffled far away, crisp & cutting when close
    const cutoff = 420 + p * p * 2350;
    this.sirenFilter.frequency.setTargetAtTime(cutoff, now, 0.05);

    const vol = Math.min(0.105, p * p * 0.105);
    this.sirenGain.gain.setTargetAtTime(vol, now, 0.055);
  }
}
