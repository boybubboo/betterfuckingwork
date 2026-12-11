import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BoxSelect, ClipboardPaste, Copy, Mic, Pause, Play, Plus, Square, Trash2, Upload, Wand2, ZoomIn, ZoomOut } from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import { RigPreviewStage } from '../shared/RigPreviewStage';
import type { CustomAssetMeta, CustomRigSettings, VoiceClipMeta } from '../../types/maker';
import { deleteVoiceRecord, getVoiceBlobRecord, listVoiceMetas, saveVoiceRecord } from '../../utils/voiceVault';
import { describeTargetKey, listStudioActors } from '../../three/universalMotionAdapter';
import {
  DEFAULT_FACE,
  DEFAULT_HEAD,
  FACE_SLIDERS,
  HEAD_SLIDERS,
  MOOD_PRESETS,
  MOUTH_SHAPE_KEYS,
  NEUTRAL_MOUTH,
  PHONEME_LIBRARY,
  autoTimeWords,
  computeEnvelope,
  findVoicedSpans,
  chipsForWord,
  getPhoneme,
  loadSavedLibrary,
  makeId,
  makeWord,
  phonemeWeight,
  resolveMouthAt,
  saveLibraryAsDefault,
  sampleKeys,
  type DialogueWord,
  type DirectorKey,
  type FaceParams,
  type HeadParams,
  type MouthShape,
  type Phoneme,
  type VoiceOverrideFrame,
} from '../../three/voiceDirector';

const DEFAULT_RIG: CustomRigSettings = {
  mode: 'procedural',
  boneMap: {},
  limbSwingAxis: 'auto',
  armRelaxAngle: 0,
  armSpreadAngle: 0,
  idleArmSpreadAngle: 0,
  mirrorArmRelax: true,
  mirrorLimbSwing: false,
  motionStrength: 1,
  headMotion: 1,
  facingOffsetDeg: 0,
};

const WAVE_H = 70;
const WORD_H = 64;
const ENVELOPE_PEAK = 0.25;

const MouthIcon: React.FC<{ shape: MouthShape }> = ({ shape }) => {
  const pur = shape.pursed ?? 0;
  const w = Math.max(3, 10 + shape.wideEe * 12 - shape.roundOo * 5 + shape.smile * 2 - pur * 5);
  const h = Math.max(0.6, 1.5 + shape.openAh * 12 + shape.roundOo * 3 - shape.close * 1.2 + pur * 2);
  const curve = shape.smile * 5;
  return (
    <svg viewBox="-16 -12 32 24" className="h-9 w-12" aria-hidden="true">
      <path
        d={`M ${-w} ${-curve} Q 0 ${h * 1.1 + curve} ${w} ${-curve} Q 0 ${-h * 0.7 + 1} ${-w} ${-curve} Z`}
        fill="#2b0f12"
        stroke="#f3ead3"
        strokeWidth="1.4"
      />
      {shape.teeth > 0.3 && (shape.upperTeeth ?? 0) > -0.5 && <rect x={-w * 0.55} y={-1.5} width={w * 1.1} height={2.2} fill="#f3ead3" />}
    </svg>
  );
};

const Slider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  lo?: string;
  hi?: string;
  hint?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, lo, hi, hint, onChange }) => (
  <label className="block" title={hint}>
    <div className="flex justify-between text-sm font-bold text-[#f3ead3]">
      <span>{label}</span>
      <span className="tabular-nums text-[#f2b84b]">{value.toFixed(2)}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={0.01}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[#f2b84b]"
    />
    {(lo || hi) && (
      <div className="flex justify-between text-xs text-[#f3ead3]/60">
        <span>{lo}</span>
        <span>{hi}</span>
      </div>
    )}
  </label>
);

export const VoiceStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const actors = useMemo(
    () => listStudioActors(store.currentProject, store.currentLevel, store.customAssets),
    [store.currentProject, store.currentLevel, store.customAssets]
  );
  const [actorId, setActorId] = useState<string>(() => actors[0]?.id ?? '');
  const actor = actors.find((a) => a.id === actorId) ?? actors[0];
  const asset: CustomAssetMeta | null = useMemo(() => {
    if (actor?.target.kind === 'customAsset') {
      const id = actor.target.assetId;
      return store.customAssets.find((a) => a.id === id) ?? null;
    }
    return null;
  }, [actor, store.customAssets]);

  const [runtime, setRuntime] = useState<{ boneNames: string[]; rigSettings: CustomRigSettings } | null>(null);
  useEffect(() => setRuntime(null), [actor?.id]);

  // Audio
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState('');
  const [duration, setDuration] = useState(0);
  const [env, setEnv] = useState<Float32Array | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [zoom, setZoom] = useState(120);

  // Dialogue
  const [script, setScript] = useState('');
  const [words, setWords] = useState<DialogueWord[]>([]);
  const [selWordId, setSelWordId] = useState<string | null>(null);
  const [selChipId, setSelChipId] = useState<string | null>(null);
  const [marqueeMode, setMarqueeMode] = useState(false);
  const [multiSel, setMultiSel] = useState<string[]>([]);
  const [clip, setClip] = useState<DialogueWord[]>([]);
  const [marquee, setMarquee] = useState<{ x0: number; x1: number } | null>(null);

  // Performance
  const [face, setFace] = useState<FaceParams>({ ...DEFAULT_FACE });
  const [head, setHead] = useState<HeadParams>({ ...DEFAULT_HEAD });
  const [keys, setKeys] = useState<DirectorKey[]>([]);
  const [mood, setMood] = useState('neutral');

  const selWord = words.find((w) => w.id === selWordId) ?? null;
  const selChip = selWord?.chips.find((c) => c.id === selChipId) ?? selWord?.chips[0] ?? null;
  const [library, setLibrary] = useState<Phoneme[]>(() => loadSavedLibrary());
  const [activePhonemeId, setActivePhonemeId] = useState('rest');
  const [libMsg, setLibMsg] = useState('');
  const activePhoneme = library.find((p) => p.id === activePhonemeId) ?? library[0];
  const selShape: MouthShape = activePhoneme?.shape ?? NEUTRAL_MOUTH;

  const frameRef = useRef<VoiceOverrideFrame | null>(null);
  const captureLivePoseRef = useRef<never>(null);
  const live = useRef({ words, library, selChipShape: selShape as MouthShape | null, face, head, keys, env, playing, time });
  live.current = { words, library, selChipShape: selShape, face, head, keys, env, playing, time };

  const pcmRef = useRef<{ data: Float32Array; rate: number } | null>(null);
  const [cutRange, setCutRange] = useState<{ t0: number; t1: number } | null>(null);

  const loadAudio = useCallback(async (file: File) => {
    const url = URL.createObjectURL(file);
    setAudioUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return url;
    });
    setAudioName(file.name);
    setPlaying(false);
    setTime(0);
    try {
      const ctx = new AudioContext();
      const buf = await ctx.decodeAudioData(await file.arrayBuffer());
      setDuration(buf.duration);
      pcmRef.current = { data: buf.getChannelData(0).slice(), rate: buf.sampleRate };
      setEnv(computeEnvelope(buf.getChannelData(0), buf.sampleRate));
      void ctx.close();
    } catch {
      setEnv(null);
    }
  }, []);

  // Saved dialogue library: audio plus the whole phoneme timeline, reusable from the website
  const [savedClips, setSavedClips] = useState<VoiceClipMeta[]>([]);
  const [savedId, setSavedId] = useState('');
  const [saveName, setSaveName] = useState('');
  const [saveMsg, setSaveMsg] = useState('');
  const refreshSaved = useCallback(() => {
    void listVoiceMetas().then((rows) => setSavedClips(rows.filter((r) => r.performance)));
  }, []);
  useEffect(() => refreshSaved(), [refreshSaved]);

  const saveToLibrary = async () => {
    if (!audioUrl) {
      setSaveMsg('Load or record audio first.');
      return;
    }
    try {
      const blob = await (await fetch(audioUrl)).blob();
      const name = saveName.trim() || audioName.replace(/\.[^.]+$/, '') || 'Dialogue';
      const existing = savedClips.find((c) => c.id === savedId);
      const meta: VoiceClipMeta = {
        id: existing && existing.name === name ? existing.id : makeId('vo'),
        name,
        mimeType: blob.type || 'audio/webm',
        byteSize: blob.size,
        durationSec: duration,
        createdAt: new Date().toISOString(),
        performance: { script, words, keys, face, head, mood },
      };
      await saveVoiceRecord(meta, await blob.arrayBuffer());
      setSavedId(meta.id);
      setSaveMsg(`Saved "${name}".`);
      refreshSaved();
    } catch {
      setSaveMsg('Could not save. Browser storage may be full.');
    }
  };

  const loadFromLibrary = async (id: string) => {
    const meta = savedClips.find((c) => c.id === id);
    const rec = await getVoiceBlobRecord(id);
    if (!meta || !rec) {
      setSaveMsg('That clip could not be found.');
      return;
    }
    await loadAudio(new File([rec.buffer], meta.name, { type: rec.mimeType }));
    const p = meta.performance as
      | { script?: string; words?: DialogueWord[]; keys?: DirectorKey[]; face?: FaceParams; head?: HeadParams; mood?: string }
      | undefined;
    setScript(p?.script ?? '');
    setWords(p?.words ?? []);
    setKeys(p?.keys ?? []);
    setFace({ ...DEFAULT_FACE, ...(p?.face ?? {}) });
    setHead({ ...DEFAULT_HEAD, ...(p?.head ?? {}) });
    setMood(p?.mood ?? 'neutral');
    setSelWordId(null);
    setSelChipId(null);
    setMultiSel([]);
    setSavedId(id);
    setSaveName(meta.name);
    setSaveMsg(`Loaded "${meta.name}".`);
  };

  const removeFromLibrary = async () => {
    if (!savedId) return;
    await deleteVoiceRecord(savedId);
    setSavedId('');
    setSaveMsg('Deleted from library.');
    refreshSaved();
  };

  const [recording, setRecording] = useState(false);
  const [recError, setRecError] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);

  const toggleRecord = useCallback(async () => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
      return;
    }
    setRecError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        recorderRef.current = null;
        const type = rec.mimeType || 'audio/webm';
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        void loadAudio(new File(chunks, `Recording.${ext}`, { type }));
      };
      recorderRef.current = rec;
      setPlaying(false);
      rec.start();
      setRecording(true);
    } catch {
      setRecError('Microphone unavailable. Allow mic access and try again.');
    }
  }, [loadAudio]);

  useEffect(
    () => () => {
      const r = recorderRef.current;
      if (r && r.state === 'recording') r.stop();
    },
    [],
  );

  // Playback clock and per-frame direction
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const a = audioRef.current;
      const L = live.current;
      const t = a && L.playing ? a.currentTime : L.time;
      if (a && L.playing) {
        setTime(t);
        if (a.ended) setPlaying(false);
      }
      let f = L.face;
      let h = L.head;
      if (L.keys.length) {
        const s = sampleKeys(L.keys, t);
        f = s.face;
        h = s.head;
      }
      let mouth: MouthShape = NEUTRAL_MOUTH;
      let speaking = false;
      let energy = 0;
      if (L.playing) {
        // Look slightly ahead so the mouth arrives on the sound instead of trailing it
        const r = resolveMouthAt(L.words, t + 0.04, L.library);
        mouth = r.shape;
        speaking = r.speaking;
        if (L.env && speaking) {
          const i = Math.min(L.env.length - 1, Math.floor(t * 100));
          energy = Math.min(1, (L.env[i] ?? 0) / ENVELOPE_PEAK);
        } else if (speaking) energy = 0.6;
      } else if (L.selChipShape) {
        mouth = L.selChipShape;
        speaking = true;
      }
      const pitch = -h.lookPitch * 0.35 + Math.sin(t * 7.3) * energy * h.nod * 0.07 + energy * h.nod * 0.04;
      const yaw = h.lookYaw * 0.5 + Math.sin(t * 1.9) * energy * h.turn * 0.12;
      const roll = h.lean * 0.25 + Math.sin(t * 2.7 + 1) * energy * h.tilt * 0.1;
      frameRef.current = { speaking, mouth, face: f, headPitch: pitch, headYaw: yaw, headRoll: roll };
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      frameRef.current = null;
    };
  }, []);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) void a.play().catch(() => setPlaying(false));
    else a.pause();
  }, [playing]);

  const seek = (t: number) => {
    const c = Math.max(0, Math.min(duration || t, t));
    if (audioRef.current) audioRef.current.currentTime = c;
    setTime(c);
  };

  const scrubbingRef = useRef(false);
  const scrubTimer = useRef<number | null>(null);
  // Jump to a time and let a short burst of audio play so the user hears where they are
  const scrubTo = (t: number) => {
    seek(t);
    const a = audioRef.current;
    if (!a || live.current.playing) return;
    void a.play().catch(() => undefined);
    if (scrubTimer.current !== null) window.clearTimeout(scrubTimer.current);
    scrubTimer.current = window.setTimeout(() => {
      if (!live.current.playing) a.pause();
    }, 110);
  };

  // Waveform drawing
  const waveRef = useRef<HTMLCanvasElement | null>(null);
  const lastWordEnd = words.reduce((m, w) => Math.max(m, w.end), 0);
  const totalW = Math.max(600, Math.ceil(Math.max(duration, lastWordEnd + 0.5) * zoom));
  useEffect(() => {
    const c = waveRef.current;
    if (!c) return;
    c.width = totalW;
    c.height = WAVE_H;
    const g = c.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, totalW, WAVE_H);
    if (!env) return;
    g.fillStyle = '#4fb59a';
    for (let x = 0; x < totalW; x++) {
      const i0 = Math.floor((x / zoom) * 100);
      const i1 = Math.max(i0 + 1, Math.floor(((x + 1) / zoom) * 100));
      let m = 0;
      for (let i = i0; i < i1 && i < env.length; i++) m = Math.max(m, env[i]);
      const h = Math.min(WAVE_H, (m / ENVELOPE_PEAK) * WAVE_H);
      g.fillRect(x, (WAVE_H - h) / 2, 1, Math.max(1, h));
    }
  }, [env, zoom, totalW]);

  const updateWord = (id: string, patch: Partial<DialogueWord>) =>
    setWords((ws) => ws.map((w) => (w.id === id ? { ...w, ...patch } : w)));

  const dragEdge = (e: React.PointerEvent, w: DialogueWord, edge: 'start' | 'end') => {
    e.stopPropagation();
    const startX = e.clientX;
    const orig = w[edge];
    const move = (ev: PointerEvent) => {
      const v = Math.max(0, orig + (ev.clientX - startX) / zoom);
      if (edge === 'start') updateWord(w.id, { start: Math.min(v, w.end - 0.03) });
      else updateWord(w.id, { end: Math.max(v, w.start + 0.03) });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const dragWords = (e: React.PointerEvent, ids: string[]) => {
    const startX = e.clientX;
    const orig = new Map(live.current.words.filter((x) => ids.includes(x.id)).map((x) => [x.id, { s: x.start, e: x.end }]));
    const minStart = Math.min(...Array.from(orig.values()).map((o) => o.s));
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 3) return;
      moved = true;
      const dt = Math.max(-minStart, dx / zoom);
      setWords((ws) =>
        ws.map((x) => {
          const o = orig.get(x.id);
          return o ? { ...x, start: o.s + dt, end: o.e + dt } : x;
        }),
      );
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (moved) setWords((ws) => [...ws].sort((a, b) => a.start - b.start));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const autoTime = () => {
  const spans = env ? findVoicedSpans(env) : [];
  const ws = script.trim()
    ? autoTimeWords(script, spans, duration, env)
    : spans.map(([a, b], i) => makeWord(`word ${i + 1}`, a, b));
    setWords(ws);
    setSelWordId(ws[0]?.id ?? null);
    setSelChipId(null);
  };

  const selectedIds = multiSel.length ? multiSel : selWordId ? [selWordId] : [];
  const cutAudio = (t0: number, t1: number) => {
    const pcm = pcmRef.current;
    if (!pcm) return;
    const a = Math.max(0, Math.floor(t0 * pcm.rate));
    const b = Math.min(pcm.data.length, Math.ceil(t1 * pcm.rate));
    if (b <= a) return;
    const out = new Float32Array(pcm.data.length - (b - a));
    out.set(pcm.data.subarray(0, a), 0);
    out.set(pcm.data.subarray(b), a);
    const s = a / pcm.rate;
    const gap = (b - a) / pcm.rate;
    setWords((ws) =>
      ws.flatMap((w) => {
        if (w.end <= s) return [w];
        if (w.start >= s + gap) return [{ ...w, start: w.start - gap, end: w.end - gap }];
        const ns = w.start < s ? w.start : s;
        const ne = w.end > s + gap ? w.end - gap : s;
        return ne - ns > 0.03 ? [{ ...w, start: ns, end: ne }] : [];
      }),
    );
    // Encode as 16-bit mono WAV so the cut audio loads like any other file
    const view = new DataView(new ArrayBuffer(44 + out.length * 2));
    const str = (o: number, v: string) => [...v].forEach((ch, i) => view.setUint8(o + i, ch.charCodeAt(0)));
    str(0, 'RIFF');
    view.setUint32(4, 36 + out.length * 2, true);
    str(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, pcm.rate, true);
    view.setUint32(28, pcm.rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    str(36, 'data');
    view.setUint32(40, out.length * 2, true);
    for (let i = 0; i < out.length; i++) {
      view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, out[i])) * 0x7fff, true);
    }
    void loadAudio(new File([view.buffer], audioName || 'Recording.wav', { type: 'audio/wav' }));
    setCutRange(null);
    setMarquee(null);
    setMultiSel([]);
    setSelWordId(null);
    setSelChipId(null);
  };
  const deleteSelected = () => {
    if (cutRange && cutRange.t1 - cutRange.t0 > 0.02) {
      cutAudio(cutRange.t0, cutRange.t1);
      return;
    }
    if (!selectedIds.length) return;
    const chipWord = selChipId && selectedIds.length === 1 ? words.find((w) => w.id === selectedIds[0]) : undefined;
    if (chipWord && chipWord.chips.length > 1 && chipWord.chips.some((c) => c.id === selChipId)) {
      updateWord(chipWord.id, { chips: chipWord.chips.filter((c) => c.id !== selChipId) });
      setSelChipId(null);
      return;
    }
    setWords((ws) => ws.filter((w) => !selectedIds.includes(w.id)));
    setMultiSel([]);
    setSelWordId(null);
    setSelChipId(null);
  };
  const copySelected = () => {
    const picked = words.filter((w) => selectedIds.includes(w.id));
    if (picked.length) setClip(picked.map((w) => ({ ...w, chips: w.chips.map((c) => ({ ...c })) })));
  };
  const pasteClip = () => {
    if (!clip.length) return;
    const base = Math.min(...clip.map((w) => w.start));
    const fresh = clip.map((w) => ({
      ...w,
      id: makeId('w'),
      start: w.start - base + time,
      end: w.end - base + time,
      chips: w.chips.map((c) => ({ ...c, id: makeId('c') })),
    }));
    setWords((ws) => [...ws, ...fresh].sort((a, b) => a.start - b.start));
    setMultiSel(fresh.map((w) => w.id));
    setSelWordId(fresh[0].id);
    setSelChipId(null);
  };
  const actionsRef = useRef({ deleteSelected, copySelected, pasteClip });
  actionsRef.current = { deleteSelected, copySelected, pasteClip };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      const typing = tag === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes((el as HTMLInputElement).type);
      if (typing || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      const mod = e.metaKey || e.ctrlKey;
      const a = actionsRef.current;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        a.deleteSelected();
      } else if (mod && e.key.toLowerCase() === 'c') {
        a.copySelected();
      } else if (mod && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        a.pasteClip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const startMarquee = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const x0 = e.clientX - r.left;
    setMarquee({ x0, x1: x0 });
    let x1 = x0;
    const move = (ev: PointerEvent) => {
      x1 = Math.max(0, Math.min(r.width, ev.clientX - r.left));
      setMarquee({ x0, x1 });
    };
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      if (!commit) return;
      const t0 = Math.min(x0, x1) / zoom;
      const t1 = Math.max(x0, x1) / zoom;
      const hit = live.current.words.filter((w) => w.end >= t0 && w.start <= t1).map((w) => w.id);
      setCutRange(t1 - t0 > 0.05 ? { t0, t1 } : null);
      setMultiSel(hit);
      setSelWordId(hit[0] ?? null);
      setSelChipId(null);
    };
    const up = () => finish(true);
    const cancel = () => finish(true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  const lastAssignRef = useRef<{ wordId: string; chipId: string; prev: string } | null>(null);
  const pickPhoneme = (id: string) => {
    setActivePhonemeId(id);
    if (selWord && selChip) {
      lastAssignRef.current = { wordId: selWord.id, chipId: selChip.id, prev: selChip.phoneme };
      assignPhoneme(id);
    }
  };
  const insertPhonemeAtPlayhead = (phoneme: string) => {
    const undo = lastAssignRef.current;
    lastAssignRef.current = null;
    const chipId = makeId('c');
    const newWordId = makeId('w');
    const label = getPhoneme(phoneme, library).label;
    let targetWordId = newWordId;
    setWords((all) => {
      const ws = undo
        ? all.map((w) =>
            w.id === undo.wordId
              ? { ...w, chips: w.chips.map((c) => (c.id === undo.chipId ? { ...c, phoneme: undo.prev } : c)) }
              : w,
          )
        : all;
      const host = ws.find((w) => time >= w.start && time <= w.end);
      const chip = { id: chipId, phoneme, weight: phonemeWeight(phoneme) };
      if (host) {
        targetWordId = host.id;
        const total = host.chips.reduce((s, c) => s + (c.weight ?? 1), 0);
        const frac = ((time - host.start) / Math.max(0.001, host.end - host.start)) * total;
        let cum = 0;
        let idx = host.chips.length;
        for (let i = 0; i < host.chips.length; i++) {
          const wt = host.chips[i].weight ?? 1;
          if (cum + wt > frac) {
            idx = frac - cum < wt / 2 ? i : i + 1;
            break;
          }
          cum += wt;
        }
        const chips = [...host.chips.slice(0, idx), chip, ...host.chips.slice(idx)];
        return ws.map((w) => (w.id === host.id ? { ...w, chips } : w));
      }
      const nextStart = ws.reduce((m, w) => (w.start > time ? Math.min(m, w.start) : m), Infinity);
      const end = Math.min(time + 0.12, nextStart);
      return [...ws, { id: newWordId, text: label, start: time, end: Math.max(end, time + 0.03), chips: [chip] }].sort(
        (a, b) => a.start - b.start,
      );
    });
    setActivePhonemeId(phoneme);
    setSelWordId(targetWordId);
    setSelChipId(chipId);
    setMultiSel([]);
  };
  const setLibShape = (key: keyof MouthShape, v: number) =>
    setLibrary((lib) => lib.map((p) => (p.id === activePhonemeId ? { ...p, shape: { ...p.shape, [key]: v } } : p)));
  const resetPhoneme = () => {
    const factory = PHONEME_LIBRARY.find((p) => p.id === activePhonemeId);
    setLibrary((lib) =>
      lib.map((p) => (p.id === activePhonemeId ? { ...p, shape: factory ? { ...factory.shape } : { ...NEUTRAL_MOUTH } } : p)),
    );
  };
  const saveAsCustom = () => {
    const name = window.prompt('Name this mouth shape', 'My shape')?.trim();
    if (!name) return;
    const id = makeId('cp');
    setLibrary((lib) => [...lib, { id, label: name, sounds: 'custom', shape: { ...selShape }, custom: true }]);
    setActivePhonemeId(id);
    if (selWord && selChip) assignPhoneme(id);
  };
  const deleteCustom = () => {
    if (!activePhoneme?.custom) return;
    setLibrary((lib) => lib.filter((p) => p.id !== activePhonemeId));
    setActivePhonemeId('rest');
  };
  const saveDefault = () => {
    saveLibraryAsDefault(library);
    setLibMsg('Saved as your default shapes');
    window.setTimeout(() => setLibMsg(''), 2500);
  };
  const assignPhoneme = (phoneme: string) => {
    if (!selWord || !selChip) return;
    updateWord(selWord.id, {
      chips: selWord.chips.map((c) => (c.id === selChip.id ? { ...c, phoneme, custom: undefined } : c)),
    });
  };
  const applyMood = (id: string) => {
    const m = MOOD_PRESETS.find((p) => p.id === id);
    if (!m) return;
    setMood(id);
    setFace({ ...m.face });
    setHead((h) => ({ ...h, ...m.head }));
  };
  const addKey = () =>
    setKeys((ks) =>
      [...ks.filter((k) => Math.abs(k.t - time) > 0.05), { id: makeId('k'), t: time, face: { ...face }, head: { ...head } }].sort(
        (a, b) => a.t - b.t
      )
    );

  const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
  const panel = 'flex w-64 shrink-0 flex-col gap-3 overflow-y-auto rounded-2xl bg-[#16302a] p-3 text-[#f3ead3]';
  const btn =
    'inline-flex items-center gap-2 rounded-xl bg-[#16302a] px-3 py-2 text-sm font-bold text-[#f3ead3] hover:ring-2 hover:ring-[#f2b84b] focus-visible:outline-2 focus-visible:outline-[#f2b84b]';

  return (
    <div className="flex size-full flex-col gap-2 p-3 pt-16 text-[#f3ead3]">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Character"
          value={actor?.id ?? ''}
          onChange={(e) => setActorId(e.target.value)}
          className="rounded-xl bg-[#16302a] px-3 py-2 text-sm font-bold"
        >
          {actors.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
        <label className={`${btn} cursor-pointer`}>
          <Upload className="size-4" aria-hidden="true" />
          {audioName || 'Load voice-over'}
          <input
            type="file"
            accept="audio/*"
            className="sr-only"
            onChange={(e) => e.target.files?.[0] && void loadAudio(e.target.files[0])}
          />
        </label>
        <input
          aria-label="Dialogue name"
          value={saveName}
          onChange={(e) => setSaveName(e.target.value)}
          placeholder="Dialogue name"
          className="w-40 rounded-xl bg-[#16302a] px-3 py-2 text-sm font-bold placeholder:text-[#f3ead3]/50"
        />
        <button type="button" className={btn} onClick={() => void saveToLibrary()}>
          Save to library
        </button>
        <select
          aria-label="Saved dialogue"
          value={savedId}
          onChange={(e) => e.target.value && void loadFromLibrary(e.target.value)}
          className="rounded-xl bg-[#16302a] px-3 py-2 text-sm font-bold"
        >
          <option value="">{savedClips.length ? 'Open saved dialogue' : 'No saved dialogue yet'}</option>
          {savedClips.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {savedId && (
          <button type="button" className={btn} onClick={() => void removeFromLibrary()}>
            <Trash2 className="size-4" aria-hidden="true" />
            Delete saved
          </button>
        )}
        {saveMsg && (
          <span role="status" className="text-sm text-[#f2b84b]">
            {saveMsg}
          </span>
        )}
        {audioUrl && (
          <audio
            ref={audioRef}
            src={audioUrl}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            onEnded={() => setPlaying(false)}
          />
        )}
      </div>

      <div className="flex min-h-0 flex-1 gap-2">
        <aside className={panel} aria-label="Phoneme library">
          <h3 className="text-base font-black">Mouth shapes</h3>
          <p className="text-xs text-[#f3ead3]/70">
            Pick a shape to edit it with the sliders on the right. {selChip ? 'It is also given to the selected beat.' : 'Select a beat on the timeline to give it a shape.'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {library.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => pickPhoneme(p.id)}
                onDoubleClick={() => insertPhonemeAtPlayhead(p.id)}
                title={`${p.sounds} (double-click to add at the playhead)`}
                aria-pressed={activePhonemeId === p.id}
                className={`flex flex-col items-center rounded-xl p-1.5 text-xs font-bold ${
                  activePhonemeId === p.id ? 'bg-[#f2b84b] text-[#0e1d18]' : 'bg-[#0e1d18] hover:ring-2 hover:ring-[#f2b84b]'
                } ${selChip?.phoneme === p.id ? 'ring-2 ring-[#4fb59a]' : ''}`}
              >
                <MouthIcon shape={p.shape} />
                {p.label}
                <span className="font-normal opacity-70">{p.sounds}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className="relative min-w-0 flex-1 overflow-hidden rounded-2xl bg-[#0e1d18]">
          <RigPreviewStage
            asset={asset}
            actorTarget={actor?.target ?? null}
            project={store.currentProject}
            currentLevel={store.currentLevel}
            customAssets={store.customAssets}
            rigSettings={runtime?.rigSettings ?? asset?.rigSettings ?? DEFAULT_RIG}
            boneNames={runtime?.boneNames ?? asset?.boneNames ?? []}
            previewSlot="idle"
            paused={false}
            showSkeleton={false}
            cameraPreset="head"
            cameraResetNonce={0}
            testOverride={null}
            highlightBoneName={null}
            poseMode={false}
            motionPlaying={false}
            workingBones={{}}
            ghostStartPose={null}
            actorArchetype={actor?.archetype}
            containerClassName="w-full h-full"
            onSelectPoseBone={() => {}}
            onGizmoRotateBone={() => {}}
            onPlayheadTick={() => {}}
            captureLivePoseRef={captureLivePoseRef}
            voiceFrameRef={frameRef}
            onRuntimeReady={(info) => setRuntime({ boneNames: info.boneNames, rigSettings: info.rigSettings })}
          />
          {!audioUrl && (
            <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-sm font-bold text-[#f3ead3]/80">
              Load a voice-over to begin. You can still pick a word and try shapes without one.
            </p>
          )}
        </div>

        <aside className={panel} aria-label="Face and head controls">
          <h3 className="text-base font-black">Shape: {activePhoneme?.label}</h3>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={btn} onClick={resetPhoneme}>
              Reset
            </button>
            <button type="button" className={btn} onClick={saveAsCustom}>
              Save as custom
            </button>
            <button type="button" className={btn} onClick={saveDefault}>
              Save as default
            </button>
            {activePhoneme?.custom && (
              <button type="button" className={btn} onClick={deleteCustom}>
                Remove
              </button>
            )}
          </div>
          {libMsg && (
            <p role="status" className="text-xs font-bold text-[#f2b84b]">
              {libMsg}
            </p>
          )}
          {(['Lips and jaw', 'Teeth', 'Tongue'] as const).map((g) => (
            <div key={g} className="flex flex-col gap-2">
              <h4 className="mt-1 text-sm font-black text-[#f2b84b]">{g}</h4>
              {MOUTH_SHAPE_KEYS.filter((k) => k.group === g).map((k) => (
                <Slider
                  key={k.key}
                  label={k.label}
                  hint={k.hint}
                  min={k.min}
                  max={k.max}
                  lo={k.lo}
                  hi={k.hi}
                  value={selShape[k.key] ?? 0}
                  onChange={(v) => setLibShape(k.key, v)}
                />
              ))}
            </div>
          ))}

          <h3 className="mt-2 text-base font-black">Mood</h3>
          <div className="flex flex-wrap gap-1.5">
            {MOOD_PRESETS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={mood === m.id}
                onClick={() => applyMood(m.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                  mood === m.id ? 'bg-[#f2b84b] text-[#0e1d18]' : 'bg-[#0e1d18] hover:ring-2 hover:ring-[#f2b84b]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {FACE_SLIDERS.map((s) => (
            <Slider {...s} value={face[s.key]} onChange={(v) => setFace((f) => ({ ...f, [s.key]: v }))} />
          ))}

          <h3 className="mt-2 text-base font-black">Head movement</h3>
          {HEAD_SLIDERS.map((s) => (
            <Slider {...s} value={head[s.key]} onChange={(v) => setHead((h) => ({ ...h, [s.key]: v }))} />
          ))}
          <button type="button" className={btn} onClick={addKey}>
            <Plus className="size-4" aria-hidden="true" />
            Set mood and head here
          </button>
        </aside>
      </div>

      <section className="rounded-2xl bg-[#16302a] p-2" aria-label="Dialogue timeline">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`${btn} ${recording ? '!bg-[#b3261e] animate-pulse' : ''}`}
            aria-pressed={recording}
            onClick={() => void toggleRecord()}
          >
            {recording ? <Square className="size-4" aria-hidden="true" /> : <Mic className="size-4" aria-hidden="true" />}
            {recording ? 'Stop' : 'Record'}
          </button>
          {audioUrl && !recording && (
            <button
              type="button"
              className={btn}
              onClick={() => {
                if (words.length && !window.confirm('Re-record? The current words and mouth shapes will be cleared.')) return;
                setPlaying(false);
                setWords([]);
                setSelWordId(null);
                setSelChipId(null);
                setMultiSel([]);
                void toggleRecord();
              }}
            >
              <Mic className="size-4" aria-hidden="true" />
              Re-record
            </button>
          )}
          <button type="button" className={btn} disabled={!audioUrl || recording} onClick={() => setPlaying((p) => !p)}>
            {playing ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <span className="tabular-nums text-sm text-[#f2b84b]">
            {fmt(time)} / {fmt(duration)}
          </span>
          {recError && (
            <span role="alert" className="text-sm text-[#f2b84b]">
              {recError}
            </span>
          )}
          <span className="mx-1 h-6 w-px bg-[#f3ead3]/20" aria-hidden="true" />
          <button
            type="button"
            className={`${btn} ${marqueeMode ? '!bg-[#f2b84b] !text-[#0e1d18]' : ''}`}
            aria-pressed={marqueeMode}
            onClick={() => setMarqueeMode((m) => !m)}
          >
            <BoxSelect className="size-4" aria-hidden="true" />
            Select
          </button>
          <button type="button" className={btn} disabled={!selectedIds.length} onClick={copySelected}>
            <Copy className="size-4" aria-hidden="true" />
            Copy
          </button>
          <button type="button" className={btn} disabled={!clip.length} onClick={pasteClip}>
            <ClipboardPaste className="size-4" aria-hidden="true" />
            Paste
          </button>
          <button type="button" className={btn} disabled={!selectedIds.length && !cutRange} onClick={deleteSelected}>
            <Trash2 className="size-4" aria-hidden="true" />
            Delete
          </button>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" className={btn} aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(30, z / 1.4))}>
              <ZoomOut className="size-4" aria-hidden="true" />
            </button>
            <button type="button" className={btn} aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(900, z * 1.4))}>
              <ZoomIn className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Mic className="size-4 text-[#f2b84b]" aria-hidden="true" />
          <input
            value={script}
            onChange={(e) => setScript(e.target.value)}
            placeholder="Type or paste what he says"
            aria-label="Dialogue script"
            className="min-w-60 flex-1 rounded-xl bg-[#0e1d18] px-3 py-2 text-sm"
          />
          <button type="button" className={btn} disabled={!script.trim() && !env} onClick={autoTime}>
            <Wand2 className="size-4" aria-hidden="true" />
            Break into words
          </button>
          {selWord && (
            <>
              <input
                value={selWord.text}
                aria-label="Selected word"
                onChange={(e) => updateWord(selWord.id, { text: e.target.value })}
                className="w-28 rounded-xl bg-[#0e1d18] px-3 py-2 text-sm"
              />
              <button
                type="button"
                className={btn}
                onClick={() =>
                  updateWord(selWord.id, { chips: chipsForWord(selWord.text) })
                }
              >
                Re-guess shapes
              </button>
              {selWord.chips.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c.id === selChip?.id}
                  onClick={() => setSelChipId(c.id)}
                  className={`rounded-lg px-2 py-1 text-xs font-bold ${
                    c.id === selChip?.id ? 'bg-[#f2b84b] text-[#0e1d18]' : 'bg-[#0e1d18]'
                  }`}
                >
                  {i + 1}: {getPhoneme(c.phoneme, library).label}
                  {c.custom ? '*' : ''}
                </button>
              ))}
              {selChip && (
                <label className="flex items-center gap-1 text-xs font-bold">
                  Beat length
                  <input
                    type="range"
                    min={0.3}
                    max={4}
                    step={0.1}
                    value={selChip.weight ?? 1}
                    onChange={(e) =>
                      updateWord(selWord.id, {
                        chips: selWord.chips.map((c) => (c.id === selChip.id ? { ...c, weight: Number(e.target.value) } : c)),
                      })
                    }
                    className="w-24 accent-[#f2b84b]"
                  />
                </label>
              )}
              <button
                type="button"
                className={btn}
                aria-label="Add a mouth shape to this word"
                onClick={() => updateWord(selWord.id, { chips: [...selWord.chips, { id: makeId('c'), phoneme: 'rest' }] })}
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
              {selWord.chips.length > 1 && selChip && (
                <button
                  type="button"
                  className={btn}
                  aria-label="Remove this mouth shape"
                  onClick={() => updateWord(selWord.id, { chips: selWord.chips.filter((c) => c.id !== selChip.id) })}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className={btn}
                onClick={() => {
                  setWords((ws) => ws.filter((w) => w.id !== selWord.id));
                  setSelWordId(null);
                }}
              >
                Delete word
              </button>
            </>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl bg-[#0e1d18]">
          <div
            className={`relative select-none touch-none ${marqueeMode ? 'cursor-crosshair' : 'cursor-pointer'}`}
            style={{ width: totalW, height: WAVE_H + WORD_H + 22 }}
            onPointerDown={(e) => {
              if (marqueeMode) {
                startMarquee(e);
                return;
              }
              setMultiSel([]);
              setCutRange(null);
              setMarquee(null);
              e.currentTarget.setPointerCapture(e.pointerId);
              scrubbingRef.current = true;
              const r = e.currentTarget.getBoundingClientRect();
              scrubTo((e.clientX - r.left) / zoom);
            }}
            onPointerMove={(e) => {
              if (!scrubbingRef.current) return;
              const r = e.currentTarget.getBoundingClientRect();
              scrubTo((e.clientX - r.left) / zoom);
            }}
            onPointerUp={() => {
              scrubbingRef.current = false;
            }}
            onPointerCancel={() => {
              scrubbingRef.current = false;
            }}
          >
            {marquee && (
              <div
                className="pointer-events-none absolute inset-y-0 z-10 border border-[#f2b84b] bg-[#f2b84b]/20"
                style={{ left: Math.min(marquee.x0, marquee.x1), width: Math.abs(marquee.x1 - marquee.x0) }}
              />
            )}
            <canvas ref={waveRef} className="absolute left-0 top-0" style={{ width: totalW, height: WAVE_H }} />
            {words.map((w) => (
              <div
                key={w.id}
                role="button"
                tabIndex={0}
                aria-label={`Word ${w.text}`}
                onPointerDown={(e) => {
                  if (marqueeMode) return;
                  e.stopPropagation();
                  setSelWordId(w.id);
                  setSelChipId(null);
                  const keepGroup = !e.shiftKey && multiSel.length > 1 && multiSel.includes(w.id);
                  setMultiSel((m) => (e.shiftKey ? (m.includes(w.id) ? m.filter((x) => x !== w.id) : [...m, w.id]) : keepGroup ? m : [w.id]));
                  seek(w.start);
                  if (!e.shiftKey) dragWords(e, keepGroup ? multiSel : [w.id]);
                }}
                onKeyDown={(e) => e.key === 'Enter' && setSelWordId(w.id)}
                className={`absolute overflow-hidden rounded-lg border text-xs font-black ${
                  w.id === selWordId || multiSel.includes(w.id) ? 'border-[#f2b84b] bg-[#f2b84b] text-[#0e1d18]' : 'border-[#4fb59a] bg-[#16302a]'
                }`}
                style={{ left: w.start * zoom, width: Math.max(8, (w.end - w.start) * zoom), top: WAVE_H + 2, height: WORD_H }}
              >
                <span
                  className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-black/30"
                  onPointerDown={(e) => dragEdge(e, w, 'start')}
                />
                <span className="absolute inset-x-2 top-0.5 truncate text-center">{w.text}</span>
                <span className="absolute inset-x-2 bottom-1 flex h-7 gap-px">
                  {w.chips.map((c) => (
                    <span
                      key={c.id}
                      role="button"
                      tabIndex={-1}
                      aria-label={`Mouth shape ${getPhoneme(c.phoneme, library).label}`}
                      onPointerDown={(e) => {
                        if (marqueeMode) return;
                        e.stopPropagation();
                        setSelWordId(w.id);
                        setSelChipId(c.id);
                        setMultiSel([w.id]);
                        setActivePhonemeId(c.phoneme);
                        seek(w.start);
                        dragWords(e, [w.id]);
                      }}
                      className={`flex min-w-0 items-center justify-center overflow-hidden rounded text-[10px] font-black ${
                        w.id === selWordId && c.id === selChip?.id ? 'bg-[#0e1d18] text-[#f2b84b]' : 'bg-black/25'
                      }`}
                      style={{ flex: `${c.weight ?? 1} 1 0` }}
                    >
                      {getPhoneme(c.phoneme, library).label.split(' ')[0]}
                    </span>
                  ))}
                </span>
                <span
                  className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-black/30"
                  onPointerDown={(e) => dragEdge(e, w, 'end')}
                />
              </div>
            ))}
            {keys.map((k) => (
              <button
                key={k.id}
                type="button"
                aria-label={`Mood key at ${fmt(k.t)}, press to remove`}
                title="Mood and head key. Click to remove."
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setKeys((ks) => ks.filter((x) => x.id !== k.id))}
                className="absolute size-3.5 rotate-45 bg-[#e8704a]"
                style={{ left: k.t * zoom - 7, top: WAVE_H + WORD_H + 6 }}
              />
            ))}
            <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#f2b84b]" style={{ left: time * zoom }} />
          </div>
        </div>
      </section>
    </div>
  );
};
