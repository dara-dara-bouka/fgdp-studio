import { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  Grid3x3,
  Activity,
  BarChart3,
  Layers,
  FolderKanban,
  Settings,
  Plug,
  Trash2,
  Send,
  Volume2,
  Radio,
  RotateCcw,
  ArrowLeftRight,
  Play,
  Square,
  Plus,
  Download,
  Upload,
  Copy,
  ChevronDown,
  Check,
} from 'lucide-react';

type NavId =
  | 'dashboard'
  | 'pads'
  | 'monitor'
  | 'analyzer'
  | 'pattern'
  | 'kits'
  | 'settings';

interface MidiLogEntry {
  id: string;
  time: string;
  dir: 'IN' | 'OUT';
  type: string;
  channel: number;
  note?: number;
  value: number;
  raw: string;
}

interface PadMapping {
  id: string;
  type: 'main' | 'rgb';
  label: string;
  midiNote: number;
  midiChannel: number;
  color: string;
  role: string;
}

interface PatternStep {
  active: boolean;
  velocity: number; // 1-127
}

interface PatternTrack {
  id: string;
  padId: string;
  steps: PatternStep[];
}

interface DrumPattern {
  name: string;
  bpm: number;
  length: 16 | 32;
  tracks: PatternTrack[];
}

interface HitSample {
  time: number; // performance.now()
  note: number;
  channel: number;
  velocity: number;
}

interface KitPreset {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  pads: PadMapping[];
}

const STORAGE_KEY_KITS = 'fgdp_studio_kits_v1';
const STORAGE_KEY_ACTIVE_KIT = 'fgdp_studio_active_kit_v1';

const RGB_PRESETS = [
  '#22d3ee', // Cyan
  '#3b82f6', // Blue
  '#a855f7', // Purple
  '#ec4899', // Pink
  '#f43f5e', // Red
  '#f97316', // Orange
  '#eab308', // Yellow
  '#22c55e', // Green
];

const createDefaultPads = (): PadMapping[] => {
  const rgbPads: PadMapping[] = Array.from({ length: 8 }, (_, i) => ({
    id: `rgb-${i + 1}`,
    type: 'rgb',
    label: `RGB ${i + 1}`,
    midiNote: 60 + i,
    midiChannel: 10,
    color: RGB_PRESETS[i % RGB_PRESETS.length],
    role: 'FX / Sample',
  }));

  // 手書き図に完全一致させた 18個のメインパッド
  // Row 1 (5個): 57, 42, 46, 42, 49
  // Row 2 (3個): 53, 38(wide), 51
  // Row 3 (7個): 43, 47, 48, 40, 48, 47, 43
  // Row 4 (3個): 37, 36(wide), 55
  const mainDefs: { label: string; note: number; role: string }[] = [
    // Row 1
    { label: 'Crash 2', note: 57, role: 'Cymbal' },
    { label: 'HH Close L', note: 42, role: 'Hi-Hat' },
    { label: 'HH Open', note: 46, role: 'Hi-Hat' },
    { label: 'HH Close R', note: 42, role: 'Hi-Hat' },
    { label: 'Crash 1', note: 49, role: 'Cymbal' },
    // Row 2
    { label: 'Ride Bell', note: 53, role: 'Cymbal' },
    { label: 'Snare', note: 38, role: 'Core' },
    { label: 'Ride', note: 51, role: 'Cymbal' },
    // Row 3
    { label: 'Floor L', note: 43, role: 'Tom' },
    { label: 'Mid Tom L', note: 47, role: 'Tom' },
    { label: 'Hi Tom L', note: 48, role: 'Tom' },
    { label: 'Snare 2', note: 40, role: 'Core' },
    { label: 'Hi Tom R', note: 48, role: 'Tom' },
    { label: 'Mid Tom R', note: 47, role: 'Tom' },
    { label: 'Floor R', note: 43, role: 'Tom' },
    // Row 4
    { label: 'Rim', note: 37, role: 'Perc' },
    { label: 'Kick', note: 36, role: 'Core' },
    { label: 'Splash', note: 55, role: 'Cymbal' },
  ];

  const mainPads: PadMapping[] = mainDefs.map((d, i) => ({
    id: `main-${i + 1}`,
    type: 'main',
    label: d.label,
    midiNote: d.note,
    midiChannel: 10,
    color: '#06b6d4',
    role: d.role,
  }));

  return [...rgbPads, ...mainPads];
};

const STORAGE_KEY_PADS = 'fgdp_studio_pads_v1';
const STORAGE_KEY_HAND = 'fgdp_studio_handedness_v1';
const STORAGE_KEY_PATTERN = 'fgdp_studio_pattern_v1';

const createEmptySteps = (len: number): PatternStep[] =>
  Array.from({ length: len }, () => ({ active: false, velocity: 100 }));

const createDefaultPattern = (): DrumPattern => ({
  name: 'Basic 8-Beat',
  bpm: 120,
  length: 16,
  tracks: [
    {
      id: 'trk-kick',
      padId: 'main-1',
      steps: createEmptySteps(16).map((s, i) =>
        i === 0 || i === 8 ? { active: true, velocity: 120 } : s
      ),
    },
    {
      id: 'trk-snare',
      padId: 'main-2',
      steps: createEmptySteps(16).map((s, i) =>
        i === 4 || i === 12 ? { active: true, velocity: 110 } : s
      ),
    },
    {
      id: 'trk-hh',
      padId: 'main-4',
      steps: createEmptySteps(16).map((s, i) =>
        i % 2 === 0 ? { active: true, velocity: i % 4 === 0 ? 95 : 65 } : s
      ),
    },
  ],
});

const NAV_ITEMS: { id: NavId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'pads', label: 'Pad Editor', icon: Grid3x3 },
  { id: 'monitor', label: 'MIDI Monitor', icon: Activity },
  { id: 'analyzer', label: 'Performance Analyzer', icon: BarChart3 },
  { id: 'pattern', label: 'Pattern Studio', icon: Layers },
  { id: 'kits', label: 'Kit Manager', icon: FolderKanban },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface SelectOption {
  value: string;
  label: string;
}

function CustomSelect({
  value,
  onChange,
  options,
  placeholder = 'Select...',
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selected = options.find((o) => o.value === value);

  return (
    <div ref={ref} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-md text-xs text-left transition-colors border ${
          open
            ? 'bg-[#16161b] border-violet-500/60 ring-1 ring-violet-500/30 text-white'
            : 'bg-[#111114] border-white/[0.1] hover:border-white/[0.22] text-zinc-100'
        }`}
      >
        <span className="truncate">{selected?.label ?? placeholder}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-white' : ''
          }`}
        />
      </button>

      {open && (
        <div className="absolute z-40 left-0 right-0 mt-1.5 py-1 rounded-lg bg-[#0e0e12]/95 backdrop-blur-xl border border-white/[0.12] shadow-2xl shadow-black/70 max-h-56 overflow-y-auto">
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value || '__empty__'}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-left transition-colors ${
                  isSelected
                    ? 'bg-white/[0.08] text-white font-medium'
                    : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavId>('dashboard');
  const [midiAccess, setMidiAccess] = useState<MIDIAccess | null>(null);
  const [inputs, setInputs] = useState<MIDIInput[]>([]);
  const [outputs, setOutputs] = useState<MIDIOutput[]>([]);
  const [selectedInputId, setSelectedInputId] = useState<string>('');
  const [selectedOutputId, setSelectedOutputId] = useState<string>('');
  const [logs, setLogs] = useState<MidiLogEntry[]>([]);
  const [lastVelocity, setLastVelocity] = useState<number>(0);
  const [lastAftertouch, setLastAftertouch] = useState<number>(0);
  const [lastNote, setLastNote] = useState<number | null>(null);
  const [testNote, setTestNote] = useState<number>(36);
  const [testChannel, setTestChannel] = useState<number>(10);
  const [status, setStatus] = useState<string>('Disconnected');

  // Log control states
  const [isLogPaused, setIsLogPaused] = useState<boolean>(false);
  const [showNoteOff, setShowNoteOff] = useState<boolean>(true);
  const [showAftertouch, setShowAftertouch] = useState<boolean>(false);

  // Pad Editor states
  const [pads, setPads] = useState<PadMapping[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PADS);
      return saved ? (JSON.parse(saved) as PadMapping[]) : createDefaultPads();
    } catch {
      return createDefaultPads();
    }
  });
  const [selectedPadId, setSelectedPadId] = useState<string>('main-1');
  const [handedness, setHandedness] = useState<'right' | 'left'>(() => {
    return (localStorage.getItem(STORAGE_KEY_HAND) as 'right' | 'left') || 'right';
  });
  const [isLearning, setIsLearning] = useState<boolean>(false);
  const [activePads, setActivePads] = useState<Record<string, number>>({});

  // Pattern Studio states
  const [pattern, setPattern] = useState<DrumPattern>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PATTERN);
      return saved ? (JSON.parse(saved) as DrumPattern) : createDefaultPattern();
    } catch {
      return createDefaultPattern();
    }
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [addTrackPadId, setAddTrackPadId] = useState('main-1');
  // Performance Analyzer states
  const [hitHistory, setHitHistory] = useState<HitSample[]>([]);

  // Kit Manager states
  const [kits, setKits] = useState<KitPreset[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_KITS);
      if (saved) return JSON.parse(saved) as KitPreset[];
    } catch {
      // ignore
    }
    return [
      {
        id: 'kit-default',
        name: 'Default FGDP-50 Kit',
        description: '実機レイアウトに合わせた初期設定',
        updatedAt: new Date().toLocaleDateString('ja-JP'),
        pads: createDefaultPads(),
      },
    ];
  });
  const [activeKitId, setActiveKitId] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEY_ACTIVE_KIT) || 'kit-default';
  });
  const [newKitName, setNewKitName] = useState<string>('');
  const [newKitDesc, setNewKitDesc] = useState<string>('');

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_KITS, JSON.stringify(kits));
  }, [kits]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_ACTIVE_KIT, activeKitId);
  }, [activeKitId]);

  const loadKit = (kit: KitPreset) => {
    setPads(kit.pads.map((p) => ({ ...p })));
    setActiveKitId(kit.id);
  };

  const saveCurrentToActiveKit = () => {
    setKits((prev) =>
      prev.map((k) =>
        k.id === activeKitId
          ? {
              ...k,
              pads: pads.map((p) => ({ ...p })),
              updatedAt: new Date().toLocaleDateString('ja-JP'),
            }
          : k
      )
    );
  };

  const createNewKit = () => {
    const name = newKitName.trim() || `Custom Kit ${kits.length + 1}`;
    const kit: KitPreset = {
      id: `kit-${Date.now()}`,
      name,
      description: newKitDesc.trim() || '現在のパッド設定から作成',
      updatedAt: new Date().toLocaleDateString('ja-JP'),
      pads: pads.map((p) => ({ ...p })),
    };
    setKits((prev) => [kit, ...prev]);
    setActiveKitId(kit.id);
    setNewKitName('');
    setNewKitDesc('');
  };

  const duplicateKit = (kit: KitPreset) => {
    const copy: KitPreset = {
      ...kit,
      id: `kit-${Date.now()}`,
      name: `${kit.name} (Copy)`,
      updatedAt: new Date().toLocaleDateString('ja-JP'),
      pads: kit.pads.map((p) => ({ ...p })),
    };
    setKits((prev) => [copy, ...prev]);
  };

  const deleteKit = (id: string) => {
    if (kits.length <= 1) return;
    if (!window.confirm('このキットを削除しますか？')) return;
    const next = kits.filter((k) => k.id !== id);
    setKits(next);
    if (activeKitId === id) {
      setActiveKitId(next[0].id);
      setPads(next[0].pads.map((p) => ({ ...p })));
    }
  };

  const exportKitJson = (kit: KitPreset) => {
    const blob = new Blob([JSON.stringify(kit, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${kit.name.replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importKitJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<KitPreset>;
        if (!Array.isArray(parsed.pads) || parsed.pads.length === 0) {
          window.alert('有効なキットJSONファイルではありません。');
          return;
        }
        const imported: KitPreset = {
          id: `kit-${Date.now()}`,
          name: parsed.name || file.name.replace(/\.json$/i, ''),
          description: parsed.description || 'JSONからインポート',
          updatedAt: new Date().toLocaleDateString('ja-JP'),
          pads: parsed.pads,
        };
        setKits((prev) => [imported, ...prev]);
        setActiveKitId(imported.id);
        setPads(imported.pads.map((p) => ({ ...p })));
      } catch {
        window.alert('JSONの読み込みに失敗しました。');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const logIdRef = useRef(0);
  const isLogPausedRef = useRef(isLogPaused);
  const isLearningRef = useRef(isLearning);
  const selectedPadIdRef = useRef(selectedPadId);
  const padsRef = useRef(pads);
  const patternRef = useRef(pattern);
  const midiAccessRef = useRef(midiAccess);
  const selectedOutputIdRef = useRef(selectedOutputId);

  useEffect(() => {
    isLogPausedRef.current = isLogPaused;
  }, [isLogPaused]);

  useEffect(() => {
    isLearningRef.current = isLearning;
  }, [isLearning]);

  useEffect(() => {
    selectedPadIdRef.current = selectedPadId;
  }, [selectedPadId]);

  useEffect(() => {
    padsRef.current = pads;
    localStorage.setItem(STORAGE_KEY_PADS, JSON.stringify(pads));
  }, [pads]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_HAND, handedness);
  }, [handedness]);

  useEffect(() => {
    patternRef.current = pattern;
    localStorage.setItem(STORAGE_KEY_PATTERN, JSON.stringify(pattern));
  }, [pattern]);

  useEffect(() => {
    midiAccessRef.current = midiAccess;
  }, [midiAccess]);

  useEffect(() => {
    selectedOutputIdRef.current = selectedOutputId;
  }, [selectedOutputId]);

  const pushLog = (entry: Omit<MidiLogEntry, 'id' | 'time'>) => {
    if (isLogPausedRef.current && entry.dir === 'IN') return;
    const now = new Date();
    const time = `${String(now.getMinutes()).padStart(2, '0')}:${String(
      now.getSeconds()
    ).padStart(2, '0')}.${String(now.getMilliseconds()).padStart(3, '0')}`;
    const newEntry: MidiLogEntry = {
      ...entry,
      id: String(++logIdRef.current),
      time,
    };
    setLogs((prev) => [newEntry, ...prev].slice(0, 120));
  };

  const triggerPadFlash = (padId: string, velocity: number) => {
    setActivePads((prev) => ({ ...prev, [padId]: velocity }));
    setTimeout(() => {
      setActivePads((prev) => {
        const next = { ...prev };
        delete next[padId];
        return next;
      });
    }, 160);
  };

  const refreshPorts = (access: MIDIAccess) => {
    const inList = Array.from(access.inputs.values());
    const outList = Array.from(access.outputs.values());
    setInputs(inList);
    setOutputs(outList);

    if (inList.length > 0 && !selectedInputId) {
      const fgdpIn = inList.find(
        (i) =>
          i.name?.toLowerCase().includes('fgdp') ||
          i.name?.toLowerCase().includes('finger')
      );
      setSelectedInputId((fgdpIn ?? inList[0]).id);
    }
    if (outList.length > 0 && !selectedOutputId) {
      const fgdpOut = outList.find(
        (o) =>
          o.name?.toLowerCase().includes('fgdp') ||
          o.name?.toLowerCase().includes('finger')
      );
      setSelectedOutputId((fgdpOut ?? outList[0]).id);
    }
  };

  const connectMIDI = async () => {
    if (!navigator.requestMIDIAccess) {
      setStatus('Web MIDI API not supported (use Chrome / Edge)');
      return;
    }
    try {
      const access = await navigator.requestMIDIAccess();
      setMidiAccess(access);
      refreshPorts(access);
      access.onstatechange = () => refreshPorts(access);
      setStatus('Connected');
    } catch {
      setStatus('MIDI Access Denied');
    }
  };
  const disconnectMIDI = () => {
    setIsPlaying(false);
    setIsLearning(false);

    if (midiAccess) {
      midiAccess.inputs.forEach((input) => {
        input.onmidimessage = null;
      });
      midiAccess.onstatechange = null;
    }

    setMidiAccess(null);
    setInputs([]);
    setOutputs([]);
    setSelectedInputId('');
    setSelectedOutputId('');
    setStatus('Disconnected');
  };

  useEffect(() => {
    if (!midiAccess || !selectedInputId) return;
    const input = midiAccess.inputs.get(selectedInputId);
    if (!input) return;

    const handleMessage = (e: MIDIMessageEvent) => {
      const data = e.data;
      if (!data || data.length === 0) return;
      const statusByte = data[0];
      const cmd = statusByte & 0xf0;
      const ch = (statusByte & 0x0f) + 1;
      const d1 = data[1] ?? 0;
      const d2 = data[2] ?? 0;
      const raw = Array.from(data)
        .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
        .join(' ');

      if (cmd === 0x90 && d2 > 0) {
        setLastNote(d1);
        setLastVelocity(d2);
        setHitHistory((prev) => [
          ...prev.slice(-999), // 直近1000打鍵まで保持
          { time: performance.now(), note: d1, channel: ch, velocity: d2 },
        ]);
        pushLog({ dir: 'IN', type: 'Note On', channel: ch, note: d1, value: d2, raw });

        if (isLearningRef.current) {
          const targetId = selectedPadIdRef.current;
          setPads((prev) =>
            prev.map((p) =>
              p.id === targetId ? { ...p, midiNote: d1, midiChannel: ch } : p
            )
          );
          setIsLearning(false);
          triggerPadFlash(targetId, d2);
        } else {
          const matched = padsRef.current.filter(
            (p) => p.midiNote === d1 && p.midiChannel === ch
          );
          matched.forEach((m) => triggerPadFlash(m.id, d2));
        }
      } else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
        pushLog({ dir: 'IN', type: 'Note Off', channel: ch, note: d1, value: d2, raw });
      } else if (cmd === 0xa0) {
        setLastAftertouch(d2);
        pushLog({ dir: 'IN', type: 'Poly Aftertouch', channel: ch, note: d1, value: d2, raw });
      } else if (cmd === 0xd0) {
        setLastAftertouch(d1);
        pushLog({ dir: 'IN', type: 'Channel Aftertouch', channel: ch, value: d1, raw });
      } else if (cmd === 0xb0) {
        pushLog({ dir: 'IN', type: 'CC', channel: ch, note: d1, value: d2, raw });
      } else {
        pushLog({
          dir: 'IN',
          type: `0x${cmd.toString(16)}`,
          channel: ch,
          note: d1,
          value: d2,
          raw,
        });
      }
    };

    input.onmidimessage = handleMessage;
    return () => {
      input.onmidimessage = null;
    };
  }, [midiAccess, selectedInputId]);

  useEffect(() => {
    if (!isPlaying) {
      setCurrentStep(-1);
      return;
    }

    let step = 0;
    const tick = () => {
      const currentPat = patternRef.current;
      const stepIdx = step % currentPat.length;
      setCurrentStep(stepIdx);

      const access = midiAccessRef.current;
      const outId = selectedOutputIdRef.current;
      const output = access && outId ? access.outputs.get(outId) : undefined;

      currentPat.tracks.forEach((trk) => {
        const cell = trk.steps[stepIdx];
        if (!cell?.active) return;

        const pad = padsRef.current.find((p) => p.id === trk.padId);
        if (!pad) return;

        triggerPadFlash(pad.id, cell.velocity);

        if (output) {
          const chOffset = Math.max(0, Math.min(15, pad.midiChannel - 1));
          output.send([0x90 + chOffset, pad.midiNote, cell.velocity]);
          setTimeout(() => {
            output.send([0x80 + chOffset, pad.midiNote, 0]);
          }, 90);
        }
      });

      step = (step + 1) % currentPat.length;
    };

    tick();
    const stepMs = (60 / patternRef.current.bpm / 4) * 1000;
    const timer = window.setInterval(tick, stepMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, pattern.bpm, pattern.length]);

  const sendTestNote = (note: number, velocity = 110, channel = testChannel) => {
    if (!midiAccess || !selectedOutputId) return;
    const output = midiAccess.outputs.get(selectedOutputId);
    if (!output) return;

    const chOffset = Math.max(0, Math.min(15, channel - 1));
    const noteOn = [0x90 + chOffset, note, velocity];
    const noteOff = [0x80 + chOffset, note, 0];
    output.send(noteOn);
    pushLog({
      dir: 'OUT',
      type: 'Note On',
      channel,
      note,
      value: velocity,
      raw: noteOn.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' '),
    });
    setTimeout(() => {
      output.send(noteOff);
    }, 150);
  };

  const updateSelectedPad = (patch: Partial<PadMapping>) => {
    setPads((prev) =>
      prev.map((p) => (p.id === selectedPadId ? { ...p, ...patch } : p))
    );
  };

  const resetPads = () => {
    if (window.confirm('パッド設定を初期値に戻しますか？')) {
      setPads(createDefaultPads());
    }
  };

  const toggleStep = (trackId: string, stepIdx: number) => {
    setPattern((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) =>
        t.id === trackId
          ? {
              ...t,
              steps: t.steps.map((s, i) =>
                i === stepIdx ? { ...s, active: !s.active } : s
              ),
            }
          : t
      ),
    }));
  };

  const cycleVelocity = (trackId: string, stepIdx: number) => {
    setPattern((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) =>
        t.id === trackId
          ? {
              ...t,
              steps: t.steps.map((s, i) => {
                if (i !== stepIdx) return s;
                const nextVel =
                  !s.active ? 100 : s.velocity < 80 ? 100 : s.velocity < 115 ? 127 : 65;
                return { active: true, velocity: nextVel };
              }),
            }
          : t
      ),
    }));
  };

  const changePatternLength = (len: 16 | 32) => {
    setPattern((prev) => ({
      ...prev,
      length: len,
      tracks: prev.tracks.map((t) => {
        if (t.steps.length === len) return t;
        if (len > t.steps.length) {
          return {
            ...t,
            steps: [...t.steps, ...createEmptySteps(len - t.steps.length)],
          };
        }
        return { ...t, steps: t.steps.slice(0, len) };
      }),
    }));
  };

  const addTrack = () => {
    if (pattern.tracks.some((t) => t.padId === addTrackPadId)) return;
    setPattern((prev) => ({
      ...prev,
      tracks: [
        ...prev.tracks,
        {
          id: `trk-${Date.now()}`,
          padId: addTrackPadId,
          steps: createEmptySteps(prev.length),
        },
      ],
    }));
  };

  const removeTrack = (trackId: string) => {
    setPattern((prev) => ({
      ...prev,
      tracks: prev.tracks.filter((t) => t.id !== trackId),
    }));
  };

  const clearPattern = () => {
    setPattern((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => ({
        ...t,
        steps: createEmptySteps(prev.length),
      })),
    }));
  };

  const rgbPads = pads.filter((p) => p.type === 'rgb');
 const mainPads = pads.filter((p) => p.type === 'main');
  const displayRgbPads = handedness === 'left' ? [...rgbPads].reverse() : rgbPads;

  const rawRows = [
    mainPads.slice(0, 5),   // Row 1: 5個
    mainPads.slice(5, 8),   // Row 2: 3個 (中央38ワイド)
    mainPads.slice(8, 15),  // Row 3: 7個
    mainPads.slice(15, 18), // Row 4: 3個 (中央36ワイド)
  ];
  const displayMainRows = rawRows.map((row) =>
    handedness === 'left' ? [...row].reverse() : row
  );
  const selectedPad = pads.find((p) => p.id === selectedPadId) ?? pads[0];

  const filteredLogs = logs.filter((log) => {
    if (!showNoteOff && log.type === 'Note Off') return false;
    if (!showAftertouch && log.type.includes('Aftertouch')) return false;
    return true;
  });

  return (
    <div className="flex flex-col h-screen bg-[#09090b] text-zinc-100 overflow-hidden">
      {/* Top Bar (Minimal, single row) */}
      <header className="h-14 shrink-0 border-b border-white/[0.08] px-6 flex items-center justify-between bg-[#09090b]/90 backdrop-blur">
        <div className="flex items-center gap-3">
          <img
            src="/favicon.png"
            alt="FGDP STUDIO"
            className="w-6 h-6 object-contain"
          />
          <span className="text-sm font-semibold tracking-widest text-white">
            FGDP <span className="fgdp-grad-text font-bold">STUDIO</span>
          </span>
          <span className="hidden sm:inline-block h-3.5 w-px bg-white/10 mx-1" />
          <span className="hidden sm:inline-block text-[11px] text-zinc-500">
            Beyond the Pad.
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-[11px] text-zinc-400">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                status === 'Connected' ? 'fgdp-grad-bg' : 'bg-zinc-600'
              }`}
            />
            <span className="hidden sm:inline">{status}</span>
          </div>

          {midiAccess ? (
            <div className="flex items-center gap-2">
              <button
                onClick={connectMIDI}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs text-zinc-200 bg-white/[0.06] hover:bg-white/[0.1] transition-colors"
              >
                <Plug className="w-3.5 h-3.5 text-cyan-400" />
                Reconnect
              </button>
              <button
                onClick={disconnectMIDI}
                className="px-3 py-1.5 rounded-md text-xs text-rose-400 hover:bg-rose-500/10 transition-colors"
              >
                Disconnect
              </button>
            </div>
          ) : (
            <button
              onClick={connectMIDI}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium text-white fgdp-grad-bg hover:opacity-90 transition-opacity"
            >
              <Plug className="w-3.5 h-3.5" />
              Connect FGDP-50
            </button>
          )}
        </div>
      </header>

      {/* Navigation Tabs (Borderless, underline accent) */}
      <nav className="shrink-0 border-b border-white/[0.08] px-6 flex items-center gap-6 overflow-x-auto bg-[#09090b]">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeNav === id;
          return (
            <button
              key={id}
              onClick={() => setActiveNav(id)}
              className={`relative py-3 flex items-center gap-2 text-xs font-medium whitespace-nowrap transition-colors ${
                active ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] fgdp-grad-bg rounded-full" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Main Workspace */}
      <main className="flex-1 overflow-auto">
        <div className="max-w-6xl mx-auto px-6 py-8">
          {activeNav === 'dashboard' ? (
            <div className="max-w-5xl space-y-6">
              {/* Top Status Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] uppercase tracking-wider text-zinc-500">
                      MIDI Connection
                    </span>
                    <span
                      className={`w-2 h-2 rounded-full ${
                        status === 'Connected' ? 'bg-cyan-400' : 'bg-zinc-600'
                      }`}
                    />
                  </div>
                  <div className="text-lg font-semibold text-white">{status}</div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    In: {inputs.find((i) => i.id === selectedInputId)?.name ?? 'None'}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    Out: {outputs.find((o) => o.id === selectedOutputId)?.name ?? 'None'}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={connectMIDI}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-cyan-500 hover:bg-cyan-400 text-zinc-950 transition-colors"
                    >
                      <Plug className="w-3.5 h-3.5" />
                      {midiAccess ? 'Reconnect' : 'Connect'}
                    </button>
                    <button
                      onClick={() => sendTestNote(36, 110, 10)}
                      disabled={!selectedOutputId}
                      className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 border border-zinc-700"
                      title="Test Kick (Ch10 / N36)"
                    >
                      <Send className="w-3.5 h-3.5 text-cyan-400" />
                      Kick
                    </button>
                  </div>
                </div>

                <div className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] space-y-3">
                  <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Active Pattern
                  </div>
                  <div className="text-lg font-semibold text-white truncate">
                    {pattern.name}
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono text-zinc-400">
                    <span>BPM {pattern.bpm}</span>
                    <span>•</span>
                    <span>{pattern.length} Steps</span>
                    <span>•</span>
                    <span>{pattern.tracks.length} Tracks</span>
                  </div>
                  <div className="pt-1">
                    <button
                      onClick={() => setIsPlaying((v) => !v)}
                      className={`w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                        isPlaying
                          ? 'bg-rose-500 hover:bg-rose-400 text-white'
                          : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700'
                      }`}
                    >
                      {isPlaying ? (
                        <>
                          <Square className="w-3.5 h-3.5 fill-current" />
                          Stop Pattern
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current text-cyan-400" />
                          Play Pattern
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] space-y-3">
                  <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Last MIDI Hit
                  </div>
                  <div className="flex items-baseline gap-3">
                    <span className="text-3xl font-mono font-semibold text-white">
                      {lastNote !== null ? `N${lastNote}` : '--'}
                    </span>
                    <span className="text-xs font-mono text-cyan-400">
                      Vel {lastVelocity}
                    </span>
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between text-[10px] text-zinc-500">
                      <span>Velocity</span>
                      <span className="font-mono">{lastVelocity} / 127</span>
                    </div>
                    <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-cyan-400 transition-all duration-75"
                        style={{ width: `${(lastVelocity / 127) * 100}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-zinc-500 pt-1">
                      <span>Aftertouch</span>
                      <span className="font-mono">{lastAftertouch} / 127</span>
                    </div>
                    <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 transition-all duration-75"
                        style={{ width: `${(lastAftertouch / 127) * 100}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Navigation Cards */}
              <div>
                <div className="text-[11px] uppercase tracking-wider text-zinc-500 mb-3">
                  Workspace Modules
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <button
                    onClick={() => setActiveNav('pads')}
                    className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] hover:border-cyan-500/50 text-left transition-colors space-y-2"
                  >
                    <Grid3x3 className="w-5 h-5 text-cyan-400" />
                    <div className="text-sm font-semibold text-white">Pad Editor</div>
                    <div className="text-xs text-zinc-400">
                      18 Main + 8 RGB Pads ({handedness === 'right' ? 'Right-handed' : 'Left-handed'})
                    </div>
                  </button>

                  <button
                    onClick={() => setActiveNav('monitor')}
                    className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] hover:border-cyan-500/50 text-left transition-colors space-y-2"
                  >
                    <Activity className="w-5 h-5 text-cyan-400" />
                    <div className="text-sm font-semibold text-white">MIDI Monitor</div>
                    <div className="text-xs text-zinc-400">
                      Realtime Log ({logs.length} events recorded)
                    </div>
                  </button>

                  <button
                    onClick={() => setActiveNav('pattern')}
                    className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] hover:border-cyan-500/50 text-left transition-colors space-y-2"
                  >
                    <Layers className="w-5 h-5 text-cyan-400" />
                    <div className="text-sm font-semibold text-white">Pattern Studio</div>
                    <div className="text-xs text-zinc-400">
                      16 / 32-Step Sequencer via MIDI Ch 10
                    </div>
                  </button>
                </div>
              </div>
            </div>
          ) : activeNav === 'pads' ? (
            <div className="max-w-6xl grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6">
              {/* Pad Surface */}
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-zinc-400">
                    8 RGB Square Pads + 18 Main Pads
                    <span className="ml-2 text-zinc-600">
                      ({handedness === 'right' ? 'Right-handed' : 'Left-handed'})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        setHandedness((h) => (h === 'right' ? 'left' : 'right'))
                      }
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-400" />
                      {handedness === 'right' ? 'Switch to Left' : 'Switch to Right'}
                    </button>
                    <button
                      onClick={resetPads}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs bg-zinc-900 hover:bg-zinc-800 text-zinc-400 border border-zinc-800"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  </div>
                </div>

                {/* Hardware Chassis Simulation */}
                <div className="p-6 rounded-xl border border-zinc-800 bg-[#14171f] space-y-6">
                  {/* 8 RGB Square Pads */}
                  <div>
                    <div className="text-[10px] uppercase tracking-widest text-zinc-500 mb-2">
                      RGB Square Pads (8)
                    </div>
                    <div className="grid grid-cols-8 gap-2">
                      {displayRgbPads.map((pad) => {
                        const isSelected = pad.id === selectedPadId;
                        const hitVel = activePads[pad.id];
                        return (
                          <button
                            key={pad.id}
                            onClick={() => {
                              setSelectedPadId(pad.id);
                              setIsLearning(false);
                              triggerPadFlash(pad.id, 110);
                              sendTestNote(pad.midiNote, 110, pad.midiChannel);
                            }}
                            className={`relative h-14 rounded-md border flex flex-col items-center justify-center p-1 transition-all duration-75 ${
                              isSelected
                                ? 'border-white ring-1 ring-white/40'
                                : 'border-zinc-700/80 hover:border-zinc-500'
                            }`}
                            style={{
                              backgroundColor: hitVel
                                ? pad.color
                                : `${pad.color}22`,
                              boxShadow: hitVel
                                ? `0 0 ${Math.round(hitVel / 6)}px ${pad.color}`
                                : 'none',
                            }}
                          >
                            <span
                              className={`text-[10px] font-medium truncate w-full text-center ${
                                hitVel ? 'text-zinc-950 font-semibold' : 'text-zinc-100'
                              }`}
                            >
                              {pad.label}
                            </span>
                            <span
                              className={`text-[9px] font-mono ${
                                hitVel ? 'text-zinc-900' : 'text-zinc-400'
                              }`}
                            >
                              N{pad.midiNote}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 18 Main Pads (FGDP-50 左右対称レイアウト) */}
                  <div>
                    <div className="text-[10px] uppercase tracking-widest text-zinc-500 mb-2">
                      Main Pads (18) — Symmetrical Layout
                    </div>
                    <div className="space-y-2.5 max-w-3xl mx-auto">
                      {displayMainRows.map((row, rowIdx) => {
                        const rowClass =
                          rowIdx === 0
                            ? // Row 1: 5個（左右対称：両端のシンバルがやや広め）
                              'grid grid-cols-[1.2fr_1fr_1fr_1fr_1.2fr] gap-2.5'
                            : rowIdx === 1
                            ? // Row 2: 3個（左右均等・中央38 Snareがワイド）
                              'grid grid-cols-[1fr_4.4fr_1fr] gap-2.5'
                            : rowIdx === 2
                            ? // Row 3: 7個（左右対称・中央40がやや広め）
                              'grid grid-cols-[1fr_0.9fr_0.9fr_1.2fr_0.9fr_0.9fr_1fr] gap-2'
                            : // Row 4: 3個（左右均等・中央36 Kickがワイド）
                              'grid grid-cols-[1fr_4.4fr_1fr] gap-2.5';

                        const padHeight =
                          rowIdx === 0
                            ? 'h-16'
                            : rowIdx === 1
                            ? 'h-20'
                            : rowIdx === 2
                            ? 'h-16'
                            : 'h-20';

                        return (
                          <div key={rowIdx} className={rowClass}>
                            {row.map((pad) => {
                              const isSelected = pad.id === selectedPadId;
                              const hitVel = activePads[pad.id];
                              const isCenterWide =
                                (rowIdx === 1 && pad.midiNote === 38) ||
                                (rowIdx === 3 && pad.midiNote === 36);

                              return (
                                <button
                                  key={pad.id}
                                  onClick={() => {
                                    setSelectedPadId(pad.id);
                                    setIsLearning(false);
                                    triggerPadFlash(pad.id, 110);
                                    sendTestNote(pad.midiNote, 110, pad.midiChannel);
                                  }}
                                  className={`${padHeight} rounded-lg border flex flex-col justify-between p-2 transition-all duration-75 ${
                                    isCenterWide ? 'items-center text-center' : 'text-left'
                                  } ${
                                    isSelected
                                      ? 'border-cyan-400 ring-1 ring-cyan-400/40 bg-zinc-800/90'
                                      : 'border-zinc-700/70 bg-zinc-900/70 hover:border-zinc-500'
                                  }`}
                                  style={{
                                    backgroundColor: hitVel
                                      ? `rgba(6, 182, 212, ${0.25 + (hitVel / 127) * 0.65})`
                                      : undefined,
                                    transform: hitVel ? 'scale(0.97)' : 'scale(1)',
                                  }}
                                >
                                  <div className="text-[11px] font-medium text-zinc-100 truncate w-full">
                                    {pad.label}
                                  </div>
                                  <div
                                    className={`flex items-center gap-2 text-[10px] font-mono text-zinc-400 ${
                                      isCenterWide ? 'justify-center' : 'justify-between w-full'
                                    }`}
                                  >
                                    <span>N{pad.midiNote}</span>
                                    <span className="text-zinc-600">Ch{pad.midiChannel}</span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                </div>
              </div>

              {/* Inspector Panel */}
              <div className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] h-fit space-y-5">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                      Selected Pad
                    </div>
                    <div className="text-sm font-semibold text-white mt-0.5">
                      {selectedPad.id.toUpperCase()}
                    </div>
                  </div>
                  <button
                    onClick={() => setIsLearning((v) => !v)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                      isLearning
                        ? 'bg-rose-500 text-white animate-pulse'
                        : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/25'
                    }`}
                  >
                    <Radio className="w-3.5 h-3.5" />
                    {isLearning ? 'Hit Pad...' : 'MIDI Learn'}
                  </button>
                </div>

                {isLearning && (
                  <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded p-2.5">
                    FGDP-50の実機パッドを1回叩くと、ノート番号とチャンネルを自動登録します。
                  </div>
                )}

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Label / Sound Name
                    </label>
                    <input
                      type="text"
                      value={selectedPad.label}
                      onChange={(e) => updateSelectedPad({ label: e.target.value })}
                      className="w-full bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        MIDI Channel
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        value={selectedPad.midiChannel}
                        onChange={(e) =>
                          updateSelectedPad({
                            midiChannel: Math.max(1, Math.min(16, Number(e.target.value))),
                          })
                        }
                        className="w-full bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 font-mono text-zinc-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        MIDI Note
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={127}
                        value={selectedPad.midiNote}
                        onChange={(e) =>
                          updateSelectedPad({
                            midiNote: Math.max(0, Math.min(127, Number(e.target.value))),
                          })
                        }
                        className="w-full bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 font-mono text-zinc-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Role / Category
                    </label>
                    <input
                      type="text"
                      value={selectedPad.role}
                      onChange={(e) => updateSelectedPad({ role: e.target.value })}
                      className="w-full bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100"
                    />
                  </div>

                  {selectedPad.type === 'rgb' && (
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1.5">
                        RGB Color
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {RGB_PRESETS.map((hex) => (
                          <button
                            key={hex}
                            onClick={() => updateSelectedPad({ color: hex })}
                            className={`w-6 h-6 rounded-full border-2 ${
                              selectedPad.color === hex
                                ? 'border-white scale-110'
                                : 'border-transparent'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  onClick={() => {
                    triggerPadFlash(selectedPad.id, 110);
                    sendTestNote(selectedPad.midiNote, 110, selectedPad.midiChannel);
                  }}
                  disabled={!selectedOutputId}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-md text-xs font-medium bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 border border-zinc-700 transition-colors"
                >
                  <Send className="w-3.5 h-3.5 text-cyan-400" />
                  Test Sound (Ch{selectedPad.midiChannel} / N{selectedPad.midiNote})
                </button>
              </div>
            </div>
          ) : activeNav === 'monitor' ? (
            <div className="max-w-5xl space-y-6">
              {/* Ports & MIDI Out Test */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-lg border border-zinc-800 bg-[#14171f] space-y-2">
                  <label className="text-[11px] uppercase tracking-wider text-zinc-500">
                    MIDI Input (From Pad)
                  </label>
                  <CustomSelect
  value={selectedInputId}
  onChange={setSelectedInputId}
  options={
    inputs.length === 0
      ? [{ value: '', label: 'No input devices' }]
      : inputs.map((i) => ({ value: i.id, label: i.name || 'Unnamed Input' }))
  }
/>
                </div>

                <div className="p-4 rounded-lg border border-zinc-800 bg-[#14171f] space-y-2">
                  <label className="text-[11px] uppercase tracking-wider text-zinc-500">
                    MIDI Output (To Pad)
                  </label>
                  <CustomSelect
  value={selectedOutputId}
  onChange={setSelectedOutputId}
  options={
    outputs.length === 0
      ? [{ value: '', label: 'No output devices' }]
      : outputs.map((o) => ({ value: o.id, label: o.name || 'Unnamed Output' }))
  }
/>
                </div>

                <div className="p-4 rounded-lg border border-zinc-800 bg-[#14171f] space-y-2">
                  <label className="text-[11px] uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                    MIDI Out Sound Test
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={testChannel}
                      onChange={(e) => setTestChannel(Number(e.target.value))}
                      title="MIDI Channel"
                      className="w-14 bg-zinc-900 border border-zinc-700 rounded px-2 py-1.5 text-xs text-zinc-100"
                    />
                    <input
                      type="number"
                      min={0}
                      max={127}
                      value={testNote}
                      onChange={(e) => setTestNote(Number(e.target.value))}
                      title="MIDI Note"
                      className="w-16 bg-zinc-900 border border-zinc-700 rounded px-2 py-1.5 text-xs text-zinc-100"
                    />
                    <button
                      onClick={() => sendTestNote(testNote, 110, testChannel)}
                      disabled={!selectedOutputId}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5 text-cyan-400" />
                      Send
                    </button>
                  </div>
                </div>
              </div>

              {/* Real-time Meters */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-lg border border-zinc-800 bg-[#14171f]">
                  <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Last Note
                  </div>
                  <div className="text-3xl font-mono font-semibold text-white mt-1">
                    {lastNote !== null ? lastNote : '--'}
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-zinc-800 bg-[#14171f]">
                  <div className="flex justify-between text-[11px] uppercase tracking-wider text-zinc-500">
                    <span>Velocity</span>
                    <span className="font-mono text-zinc-300">{lastVelocity}</span>
                  </div>
                  <div className="h-2.5 bg-zinc-800 rounded-full overflow-hidden mt-4">
                    <div
                      className="h-full bg-cyan-400 transition-all duration-75"
                      style={{ width: `${(lastVelocity / 127) * 100}%` }}
                    />
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-zinc-800 bg-[#14171f]">
                  <div className="flex justify-between text-[11px] uppercase tracking-wider text-zinc-500">
                    <span>Aftertouch</span>
                    <span className="font-mono text-zinc-300">{lastAftertouch}</span>
                  </div>
                  <div className="h-2.5 bg-zinc-800 rounded-full overflow-hidden mt-4">
                    <div
                      className="h-full bg-blue-500 transition-all duration-75"
                      style={{ width: `${(lastAftertouch / 127) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Event Log */}
              <div className="rounded-lg border border-zinc-800 bg-[#14171f] overflow-hidden">
                <div className="px-4 py-3 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-300">
                    Realtime MIDI Event Log ({filteredLogs.length})
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showNoteOff}
                        onChange={(e) => setShowNoteOff(e.target.checked)}
                      />
                      Note Off
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showAftertouch}
                        onChange={(e) => setShowAftertouch(e.target.checked)}
                      />
                      Aftertouch
                    </label>
                    <button
                      onClick={() => setIsLogPaused((v) => !v)}
                      className={`px-2 py-0.5 rounded text-[11px] border ${
                        isLogPaused
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700'
                      }`}
                    >
                      {isLogPaused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      onClick={() => setLogs([])}
                      className="flex items-center gap-1.5 text-[11px] text-zinc-400 hover:text-zinc-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear
                    </button>
                  </div>
                </div>

                <div className="max-h-[420px] overflow-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-zinc-900/80 text-zinc-500 sticky top-0">
                      <tr>
                        <th className="px-4 py-2 font-normal">Time</th>
                        <th className="px-4 py-2 font-normal">Dir</th>
                        <th className="px-4 py-2 font-normal">Type</th>
                        <th className="px-4 py-2 font-normal">Ch</th>
                        <th className="px-4 py-2 font-normal">Note / CC</th>
                        <th className="px-4 py-2 font-normal">Value</th>
                        <th className="px-4 py-2 font-normal">Raw (Hex)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {filteredLogs.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-4 py-8 text-center text-zinc-500 font-sans"
                          >
                            FGDP-50を接続してパッドを叩くと、ここにMIDIデータが表示されます。
                          </td>
                        </tr>
                      ) : (
                        filteredLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-zinc-800/30">
                            <td className="px-4 py-1.5 text-zinc-500">{log.time}</td>
                            <td
                              className={`px-4 py-1.5 ${
                                log.dir === 'IN' ? 'text-cyan-400' : 'text-blue-400'
                              }`}
                            >
                              {log.dir}
                            </td>
                            <td className="px-4 py-1.5 text-zinc-200">{log.type}</td>
                            <td className="px-4 py-1.5 text-zinc-400">{log.channel}</td>
                            <td className="px-4 py-1.5 text-zinc-200">{log.note ?? '-'}</td>
                            <td className="px-4 py-1.5 text-zinc-200">{log.value}</td>
                            <td className="px-4 py-1.5 text-zinc-500">{log.raw}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
        ) : activeNav === 'analyzer' ? (
            (() => {
              const totalHits = hitHistory.length;
              const avgVel =
                totalHits > 0
                  ? Math.round(
                      hitHistory.reduce((acc, h) => acc + h.velocity, 0) / totalHits
                    )
                  : 0;
              const maxVel =
                totalHits > 0 ? Math.max(...hitHistory.map((h) => h.velocity)) : 0;

              // 直近16打の間隔から16分音符基準の推定BPMを算出
              let estBpm: number | null = null;
              if (totalHits >= 2) {
                const recent = hitHistory.slice(-16);
                const deltas: number[] = [];
                for (let i = 1; i < recent.length; i++) {
                  const dt = recent[i].time - recent[i - 1].time;
                  if (dt > 40 && dt < 2000) deltas.push(dt);
                }
                if (deltas.length > 0) {
                  const avgMs =
                    deltas.reduce((a, b) => a + b, 0) / deltas.length;
                  estBpm = Math.round(60000 / (avgMs * 4));
                }
              }

              // ベロシティ4段階分布
              const bins = [
                { label: 'Ghost (1–32)', count: 0, color: 'bg-sky-500/70' },
                { label: 'Soft (33–64)', count: 0, color: 'bg-cyan-400/80' },
                { label: 'Med (65–96)', count: 0, color: 'bg-teal-400' },
                { label: 'Hard (97–127)', count: 0, color: 'bg-rose-400' },
              ];
              hitHistory.forEach((h) => {
                if (h.velocity <= 32) bins[0].count++;
                else if (h.velocity <= 64) bins[1].count++;
                else if (h.velocity <= 96) bins[2].count++;
                else bins[3].count++;
              });
              const maxBin = Math.max(1, ...bins.map((b) => b.count));

              // ノート別集計
              const noteStatsMap = new Map<
                string,
                { note: number; channel: number; count: number; velSum: number }
              >();
              hitHistory.forEach((h) => {
                const key = `${h.channel}-${h.note}`;
                const prev = noteStatsMap.get(key) ?? {
                  note: h.note,
                  channel: h.channel,
                  count: 0,
                  velSum: 0,
                };
                prev.count++;
                prev.velSum += h.velocity;
                noteStatsMap.set(key, prev);
              });
              const noteStats = Array.from(noteStatsMap.values()).sort(
                (a, b) => b.count - a.count
              );

              return (
                <div className="max-w-5xl space-y-6">
                  {/* Header & Reset */}
                  <div className="flex items-center justify-between">
                    <div className="text-xs text-zinc-400">
                      実機から受信した打鍵データをリアルタイムに集計します（直近1,000打まで保持）。
                    </div>
                    <button
                      onClick={() => setHitHistory([])}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Session
                    </button>
                  </div>

                  {/* Summary Cards */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="p-4 rounded-xl border border-zinc-800 bg-[#14171f]">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                        Total Hits
                      </div>
                      <div className="text-3xl font-mono font-semibold text-white mt-1">
                        {totalHits}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl border border-zinc-800 bg-[#14171f]">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                        Avg Velocity
                      </div>
                      <div className="text-3xl font-mono font-semibold text-cyan-400 mt-1">
                        {avgVel}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl border border-zinc-800 bg-[#14171f]">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                        Max Velocity
                      </div>
                      <div className="text-3xl font-mono font-semibold text-rose-400 mt-1">
                        {maxVel}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl border border-zinc-800 bg-[#14171f]">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                        Est. Tempo (16th)
                      </div>
                      <div className="text-3xl font-mono font-semibold text-white mt-1">
                        {estBpm ?? '--'}
                      </div>
                    </div>
                  </div>

                  {/* Velocity Distribution */}
                  <div className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] space-y-4">
                    <div className="text-xs font-medium text-zinc-300">
                      Velocity Distribution
                    </div>
                    <div className="space-y-3">
                      {bins.map((b) => {
                        const pct = totalHits > 0 ? Math.round((b.count / totalHits) * 100) : 0;
                        return (
                          <div key={b.label} className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-zinc-400">{b.label}</span>
                              <span className="font-mono text-zinc-300">
                                {b.count} hits ({pct}%)
                              </span>
                            </div>
                            <div className="h-2.5 bg-zinc-900 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${b.color} transition-all duration-150`}
                                style={{ width: `${(b.count / maxBin) * 100}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Pad Hit Breakdown */}
                  <div className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] space-y-3">
                    <div className="text-xs font-medium text-zinc-300">
                      Pad Hit Breakdown
                    </div>
                    {noteStats.length === 0 ? (
                      <div className="py-8 text-center text-xs text-zinc-500">
                        FGDP-50のパッドを叩くと、ここにパッド別の回数と平均ベロシティが表示されます。
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {noteStats.map((st) => {
                          const matchedPad = pads.find(
                            (p) => p.midiNote === st.note && p.midiChannel === st.channel
                          );
                          const padAvgVel = Math.round(st.velSum / st.count);
                          const ratio = totalHits > 0 ? (st.count / totalHits) * 100 : 0;
                          return (
                            <div
                              key={`${st.channel}-${st.note}`}
                              className="p-3 rounded-lg bg-zinc-900/70 border border-zinc-800/80 space-y-1.5"
                            >
                              <div className="flex items-center justify-between text-xs">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium text-zinc-100">
                                    {matchedPad?.label ?? `Note ${st.note}`}
                                  </span>
                                  <span className="text-[10px] font-mono text-zinc-500">
                                    Ch{st.channel} / N{st.note}
                                  </span>
                                </div>
                                <div className="flex items-center gap-4 font-mono text-[11px]">
                                  <span className="text-zinc-400">
                                    Avg Vel: <span className="text-cyan-400">{padAvgVel}</span>
                                  </span>
                                  <span className="text-zinc-200 w-20 text-right">
                                    {st.count} ({Math.round(ratio)}%)
                                  </span>
                                </div>
                              </div>
                              <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-cyan-500 transition-all duration-150"
                                  style={{ width: `${ratio}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()  
        ) : activeNav === 'pattern' ? (
            <div className="max-w-6xl space-y-5">
              {/* Transport Bar */}
              <div className="p-4 rounded-xl border border-zinc-800 bg-[#14171f] flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setIsPlaying((v) => !v)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors ${
                      isPlaying
                        ? 'bg-rose-500 hover:bg-rose-400 text-white'
                        : 'bg-cyan-500 hover:bg-cyan-400 text-zinc-950'
                    }`}
                  >
                    {isPlaying ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current" />
                        Stop
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Play
                      </>
                    )}
                  </button>

                  <input
                    type="text"
                    value={pattern.name}
                    onChange={(e) =>
                      setPattern((prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="bg-zinc-900 border border-zinc-700 rounded px-3 py-1.5 text-xs text-zinc-100 w-44"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex items-center gap-2 text-zinc-400">
                    BPM
                    <input
                      type="number"
                      min={40}
                      max={240}
                      value={pattern.bpm}
                      onChange={(e) =>
                        setPattern((prev) => ({
                          ...prev,
                          bpm: Math.max(40, Math.min(240, Number(e.target.value) || 120)),
                        }))
                      }
                      className="w-16 bg-zinc-900 border border-zinc-700 rounded px-2 py-1 font-mono text-zinc-100"
                    />
                  </label>

                  <div className="flex rounded border border-zinc-700 overflow-hidden">
                    {([16, 32] as const).map((len) => (
                      <button
                        key={len}
                        onClick={() => changePatternLength(len)}
                        className={`px-2.5 py-1 text-xs font-mono ${
                          pattern.length === len
                            ? 'bg-cyan-500/20 text-cyan-300'
                            : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {len}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={clearPattern}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-400 hover:text-zinc-200"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                </div>
              </div>

              {/* Sequencer Grid */}
              <div className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] overflow-x-auto">
                <div className="min-w-[780px] space-y-2">
                  {/* Step Ruler */}
                  <div className="flex items-center gap-2">
                    <div className="w-40 shrink-0 text-[10px] uppercase tracking-wider text-zinc-500">
                      Track (Pad)
                    </div>
                    <div
                      className="flex-1 grid gap-1"
                      style={{
                        gridTemplateColumns: `repeat(${pattern.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {Array.from({ length: pattern.length }, (_, i) => (
                        <div
                          key={i}
                          className={`text-center text-[10px] font-mono py-0.5 rounded ${
                            currentStep === i
                              ? 'bg-cyan-400 text-zinc-950 font-bold'
                              : i % 4 === 0
                              ? 'text-zinc-200'
                              : 'text-zinc-600'
                          }`}
                        >
                          {i + 1}
                        </div>
                      ))}
                    </div>
                    <div className="w-7 shrink-0" />
                  </div>

                  {/* Tracks */}
                  {pattern.tracks.map((track) => {
                    const pad = pads.find((p) => p.id === track.padId);
                    return (
                      <div key={track.id} className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            if (pad) {
                              triggerPadFlash(pad.id, 110);
                              sendTestNote(pad.midiNote, 110, pad.midiChannel);
                            }
                          }}
                          className="w-40 shrink-0 px-2.5 py-2 rounded bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-left flex items-center justify-between"
                        >
                          <span className="text-xs font-medium text-zinc-100 truncate">
                            {pad?.label ?? track.padId}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-500 ml-1">
                            N{pad?.midiNote ?? '--'}
                          </span>
                        </button>

                        <div
                          className="flex-1 grid gap-1"
                          style={{
                            gridTemplateColumns: `repeat(${pattern.length}, minmax(0, 1fr))`,
                          }}
                        >
                          {track.steps.map((cell, i) => {
                            const isBeat = i % 4 === 0;
                            const isCurrent = currentStep === i;
                            const opacity = cell.active
                              ? 0.35 + (cell.velocity / 127) * 0.65
                              : 1;
                            return (
                              <button
                                key={i}
                                onClick={(e) => {
                                  if (e.shiftKey) {
                                    cycleVelocity(track.id, i);
                                  } else {
                                    toggleStep(track.id, i);
                                  }
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  cycleVelocity(track.id, i);
                                }}
                                title={
                                  cell.active
                                    ? `Step ${i + 1} | Vel: ${cell.velocity} (Right-click/Shift to change)`
                                    : `Step ${i + 1}`
                                }
                                className={`h-9 rounded border transition-all ${
                                  isCurrent
                                    ? 'border-white ring-1 ring-white/50'
                                    : cell.active
                                    ? 'border-cyan-400/70'
                                    : isBeat
                                    ? 'border-zinc-700/80 bg-zinc-800/50 hover:bg-zinc-700/60'
                                    : 'border-zinc-800/80 bg-zinc-900/60 hover:bg-zinc-800/60'
                                }`}
                                style={{
                                  backgroundColor: cell.active
                                    ? `rgba(6, 182, 212, ${opacity})`
                                    : undefined,
                                }}
                              />
                            );
                          })}
                        </div>

                        <button
                          onClick={() => removeTrack(track.id)}
                          className="w-7 h-9 shrink-0 flex items-center justify-center rounded text-zinc-600 hover:text-rose-400 hover:bg-zinc-800/60"
                          title="Remove track"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Add Track */}
                <div className="mt-5 pt-4 border-t border-zinc-800/80 flex items-center gap-2">
                  <div className="w-64">
                    <CustomSelect
                      value={addTrackPadId}
                      onChange={setAddTrackPadId}
                      options={pads.map((p) => ({
                        value: p.id,
                        label: `${p.label} (Ch${p.midiChannel} / N${p.midiNote})`,
                      }))}
                    />
                  </div>
                  <button
                    onClick={addTrack}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100"
                  >
                    <Plus className="w-3.5 h-3.5 text-cyan-400" />
                    Add Track
                  </button>
                  <span className="ml-auto text-[11px] text-zinc-500">
                    Tip: Right-click or Shift+Click a step to cycle velocity (65 / 100 / 127)
                  </span>
                </div>
              </div>
            </div>
            ) : activeNav === 'kits' ? (
            <div className="max-w-5xl space-y-6">
              {/* Save / Create Bar */}
              <div className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-zinc-200">
                      現在のパッド設定を保存 / 新規キット作成
                    </div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">
                      Pad Editorで編集したラベル・色・ノート番号をプリセットとして保存できます。
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={saveCurrentToActiveKit}
                      className="px-3 py-1.5 rounded text-xs font-medium bg-cyan-500 hover:bg-cyan-400 text-zinc-950 transition-colors"
                    >
                      選択中キットに上書き保存
                    </button>
                    <label className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-cyan-400" />
                      Import JSON
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={importKitJson}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2.5 pt-2 border-t border-zinc-800/80">
                  <input
                    type="text"
                    placeholder="新しいキット名（例: Rock Kit）"
                    value={newKitName}
                    onChange={(e) => setNewKitName(e.target.value)}
                    className="bg-zinc-900 border border-zinc-700 rounded px-3 py-1.5 text-xs text-zinc-100"
                  />
                  <input
                    type="text"
                    placeholder="メモ（例: ユーザーキット1用）"
                    value={newKitDesc}
                    onChange={(e) => setNewKitDesc(e.target.value)}
                    className="bg-zinc-900 border border-zinc-700 rounded px-3 py-1.5 text-xs text-zinc-100"
                  />
                  <button
                    onClick={createNewKit}
                    className="flex items-center justify-center gap-1.5 px-4 py-1.5 rounded text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700"
                  >
                    <Plus className="w-3.5 h-3.5 text-cyan-400" />
                    新規保存
                  </button>
                </div>
              </div>

              {/* Kit List */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {kits.map((kit) => {
                  const isActive = kit.id === activeKitId;
                  return (
                    <div
                      key={kit.id}
                      className={`p-5 rounded-xl border transition-colors space-y-4 ${
                        isActive
                          ? 'border-cyan-500/60 bg-cyan-500/5'
                          : 'border-zinc-800 bg-[#14171f]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-white truncate">
                              {kit.name}
                            </span>
                            {isActive && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                                Active
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-zinc-400 mt-1 truncate">
                            {kit.description}
                          </div>
                          <div className="text-[10px] font-mono text-zinc-500 mt-1.5">
                            Updated: {kit.updatedAt} • {kit.pads.length} pads
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800/80">
                        <button
                          onClick={() => loadKit(kit)}
                          className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                            isActive
                              ? 'bg-zinc-800 text-zinc-400 cursor-default'
                              : 'bg-cyan-500 hover:bg-cyan-400 text-zinc-950'
                          }`}
                        >
                          {isActive ? 'Loaded' : 'Load'}
                        </button>
                        <button
                          onClick={() => duplicateKit(kit)}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700"
                          title="Duplicate"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </button>
                        <button
                          onClick={() => exportKitJson(kit)}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700"
                          title="Export JSON"
                        >
                          <Download className="w-3.5 h-3.5" />
                          JSON
                        </button>
                        {kits.length > 1 && (
                          <button
                            onClick={() => deleteKit(kit.id)}
                            className="ml-auto p-1.5 rounded text-zinc-500 hover:text-rose-400 hover:bg-zinc-800/60"
                            title="Delete Kit"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl space-y-6">
              {/* General Preferences */}
              <div className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] space-y-4">
                <div className="text-xs font-semibold text-zinc-200 border-b border-zinc-800 pb-2">
                  General Preferences
                </div>

                <div className="flex items-center justify-between text-xs">
                  <div>
                    <div className="text-zinc-200">Pad Orientation (Handedness)</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">
                      Pad Editor の左右配列を利き手に合わせて反転します
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      setHandedness((h) => (h === 'right' ? 'left' : 'right'))
                    }
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-400" />
                    {handedness === 'right' ? 'Right-handed' : 'Left-handed'}
                  </button>
                </div>

                <div className="flex items-center justify-between text-xs pt-3 border-t border-zinc-800/70">
                  <div>
                    <div className="text-zinc-200">Default Test Channel</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">
                      MIDI Monitor のテスト送信で使う初期チャンネル（FGDP-50 は Ch 10）
                    </div>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={testChannel}
                    onChange={(e) =>
                      setTestChannel(Math.max(1, Math.min(16, Number(e.target.value) || 10)))
                    }
                    className="w-16 bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 font-mono text-zinc-100 text-right"
                  />
                </div>
              </div>

              {/* Monitor Preferences */}
              <div className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] space-y-4">
                <div className="text-xs font-semibold text-zinc-200 border-b border-zinc-800 pb-2">
                  MIDI Monitor Filters
                </div>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="text-zinc-300">Show Note Off Events</span>
                  <input
                    type="checkbox"
                    checked={showNoteOff}
                    onChange={(e) => setShowNoteOff(e.target.checked)}
                  />
                </label>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="text-zinc-300">Show Aftertouch Events</span>
                  <input
                    type="checkbox"
                    checked={showAftertouch}
                    onChange={(e) => setShowAftertouch(e.target.checked)}
                  />
                </label>
              </div>

              {/* Data Management */}
              <div className="p-5 rounded-xl border border-rose-500/30 bg-[#14171f] space-y-4">
                <div className="text-xs font-semibold text-rose-300 border-b border-zinc-800 pb-2">
                  Data Management
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="text-zinc-200">Reset All Local Data</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">
                      ブラウザに保存されたパッド・パターン・キット設定をすべて初期化します。
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      if (
                        window.confirm(
                          'すべての保存データ（パッド・パターン・キット）を初期化しますか？この操作は取り消せません。'
                        )
                      ) {
                        localStorage.removeItem(STORAGE_KEY_PADS);
                        localStorage.removeItem(STORAGE_KEY_HAND);
                        localStorage.removeItem(STORAGE_KEY_PATTERN);
                        localStorage.removeItem(STORAGE_KEY_KITS);
                        localStorage.removeItem(STORAGE_KEY_ACTIVE_KIT);
                        window.location.reload();
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Reset All Data
                  </button>
                </div>
              </div>

              {/* About */}
              <div className="p-5 rounded-xl border border-zinc-800 bg-[#14171f] text-xs space-y-2 text-zinc-400">
                <div className="font-semibold text-zinc-200">About FGDP STUDIO</div>
                <div className="flex justify-between">
                  <span>Version</span>
                  <span className="font-mono text-zinc-300">1.0.0</span>
                </div>
                <div className="flex justify-between">
                  <span>Web MIDI API Support</span>
                  <span
                    className={`font-mono ${
                      'requestMIDIAccess' in navigator
                        ? 'text-cyan-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {'requestMIDIAccess' in navigator ? 'Supported' : 'Not Supported'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Target Hardware</span>
                  <span className="font-mono text-zinc-300">Yamaha FGDP-50</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}