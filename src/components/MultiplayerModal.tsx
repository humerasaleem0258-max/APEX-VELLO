import React, { useEffect, useState } from 'react';
import { ArrowLeft, Copy, Check, Users, Play, RefreshCw } from 'lucide-react';
import { TRACK_META, TRACK_ORDER } from '../game/config';
import type { MultiplayerRoomState, PlayerProfile, TrackId } from '../game/types';

interface OpenRoomSummary {
  code: string;
  trackId: TrackId;
  players: number;
  maxPlayers: number;
}

interface MultiplayerModalProps {
  profile: PlayerProfile;
  room: MultiplayerRoomState | null;
  selfId: string;
  error: string | null;
  onDriverNameChange: (name: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onSelectTrack: (trackId: TrackId) => void;
  onStartRace: () => void;
  onBack: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  profile,
  room,
  selfId,
  error,
  onDriverNameChange,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onSelectTrack,
  onStartRace,
  onBack,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [openRooms, setOpenRooms] = useState<OpenRoomSummary[]>([]);

  const fetchRooms = () => {
    fetch('/api/rooms')
      .then((r) => r.json())
      .then((d) => setOpenRooms(Array.isArray(d.rooms) ? d.rooms : []))
      .catch(() => setOpenRooms([]));
  };

  useEffect(() => {
    fetchRooms();
  }, [room]);

  const selfPlayer = room?.players.find((p) => p.id === selfId);
  const isHost = room?.hostId === selfId;

  const handleCopy = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/45"
      data-testid="multiplayer-screen"
    >
      <div className="w-full max-w-2xl bg-[#0b1018]/96 border border-white/15 p-6 text-white">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="font-display text-3xl font-extrabold italic tracking-wide leading-none">
                MULTIPLAYER PADDOCK
              </h2>
              <p className="text-[11px] font-mono-tech tracking-[0.16em] text-zinc-400 mt-1">
                LIVE WEBSOCKET RACING · UP TO 6 DRIVERS
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (room) onLeaveRoom();
              onBack();
            }}
            className="flex items-center gap-2 px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono-tech cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            CLOSE
          </button>
        </div>

        {error && (
          <div className="mt-4 px-3 py-2 bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-mono-tech">
            {error}
          </div>
        )}

        {!room ? (
          <div className="mt-5 space-y-5">
            <div>
              <label className="block text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400 mb-1.5">
                DRIVER CALLSIGN
              </label>
              <input
                type="text"
                maxLength={16}
                value={profile.driverName}
                onChange={(e) => onDriverNameChange(e.target.value.toUpperCase())}
                placeholder="DRIVER 01"
                className="w-full px-3.5 py-2.5 bg-black/40 border border-white/15 focus:border-cyan-400 outline-none font-mono-tech text-sm text-white uppercase"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white/[0.03] border border-white/10 p-4 flex flex-col justify-between gap-4">
                <div>
                  <h3 className="font-display text-xl font-bold italic">HOST A LOBBY</h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    Create a private room code and pick the circuit for friends or AI rivals.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onCreateRoom}
                  className="w-full py-2.5 bg-cyan-400 hover:bg-cyan-300 text-zinc-950 font-mono-tech text-xs font-bold tracking-[0.16em] uppercase cursor-pointer"
                >
                  CREATE ROOM
                </button>
              </div>

              <div className="bg-white/[0.03] border border-white/10 p-4 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="font-display text-xl font-bold italic">JOIN BY CODE</h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    Enter a 5-character lobby code to connect directly.
                  </p>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="ABC12"
                    className="flex-1 px-3 py-2 bg-black/40 border border-white/15 focus:border-cyan-400 outline-none font-mono-tech text-sm uppercase tracking-[0.2em]"
                  />
                  <button
                    type="button"
                    disabled={joinCode.trim().length < 4}
                    onClick={() => onJoinRoom(joinCode)}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-zinc-500 text-zinc-950 font-mono-tech text-xs font-bold uppercase cursor-pointer"
                  >
                    JOIN
                  </button>
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400">
                  OPEN ROOMS ({openRooms.length})
                </span>
                <button
                  type="button"
                  onClick={fetchRooms}
                  className="flex items-center gap-1 text-[10px] font-mono-tech text-zinc-400 hover:text-white cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  REFRESH
                </button>
              </div>
              {openRooms.length === 0 ? (
                <div className="border border-dashed border-white/12 p-4 text-center text-xs text-zinc-500 font-mono-tech">
                  NO ACTIVE ROOMS — CREATE ONE TO GET STARTED
                </div>
              ) : (
                <div className="space-y-2 max-h-36 overflow-y-auto apex-scroll">
                  {openRooms.map((r) => (
                    <div
                      key={r.code}
                      className="flex items-center justify-between px-3 py-2 bg-white/[0.03] border border-white/10"
                    >
                      <div className="flex items-center gap-3 font-mono-tech text-xs">
                        <span className="text-cyan-400 font-bold tracking-[0.18em]">{r.code}</span>
                        <span className="text-zinc-300">{TRACK_META[r.trackId].name}</span>
                        <span className="text-zinc-500">
                          {r.players}/{r.maxPlayers}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onJoinRoom(r.code)}
                        className="px-3 py-1 bg-white/10 hover:bg-white/20 text-[11px] font-mono-tech cursor-pointer"
                      >
                        JOIN
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white/[0.04] border border-white/10 p-4">
              <div>
                <div className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400">
                  ROOM CODE
                </div>
                <div className="flex items-center gap-3 mt-1">
                  <span className="font-mono-tech text-3xl font-bold tracking-[0.22em] text-cyan-400">
                    {room.code}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 px-2.5 py-1 bg-white/10 hover:bg-white/20 text-[11px] font-mono-tech cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'COPIED' : 'COPY'}
                  </button>
                </div>
              </div>

              <div className="flex flex-col items-end">
                <div className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400 mb-1.5">
                  CIRCUIT
                </div>
                {isHost ? (
                  <select
                    value={room.trackId}
                    onChange={(e) => onSelectTrack(e.target.value as TrackId)}
                    aria-label="Select multiplayer circuit"
                    className="px-3 py-1.5 bg-[#0b1018] border border-white/25 focus:border-amber-400 outline-none text-xs font-mono-tech font-bold text-amber-300 uppercase cursor-pointer"
                  >
                    {TRACK_ORDER.map((tid, idx) => (
                      <option key={tid} value={tid} className="bg-[#0b1018] text-white">
                        {String(idx + 1).padStart(2, '0')} · {TRACK_META[tid].name} ({TRACK_META[tid].biomeKey.toUpperCase()})
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="font-display text-xl font-bold italic text-amber-400">
                    {TRACK_META[room.trackId].name}
                  </span>
                )}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-mono-tech tracking-[0.18em] text-zinc-400 mb-2">
                CONNECTED DRIVERS ({room.players.length}/6)
              </div>
              <div className="space-y-2">
                {room.players.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-3.5 py-2.5 bg-white/[0.03] border border-white/10"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-3.5 h-3.5 inline-block border border-white/40"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-mono-tech text-sm font-bold text-white">
                        {p.name}
                        {p.id === selfId && (
                          <span className="ml-2 text-[10px] text-cyan-400">(YOU)</span>
                        )}
                      </span>
                      {p.isHost && (
                        <span className="text-[10px] font-mono-tech px-1.5 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/40">
                          HOST
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-[11px] font-mono-tech font-bold ${
                        p.ready ? 'text-emerald-400' : 'text-zinc-500'
                      }`}
                    >
                      {p.ready ? 'READY' : 'WAITING'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={onLeaveRoom}
                className="px-4 py-2.5 bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono-tech uppercase cursor-pointer"
              >
                LEAVE ROOM
              </button>

              <div className="flex gap-2">
                {!isHost && (
                  <button
                    type="button"
                    onClick={() => onToggleReady(!selfPlayer?.ready)}
                    className={`px-5 py-2.5 text-xs font-mono-tech font-bold uppercase cursor-pointer ${
                      selfPlayer?.ready
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'bg-white/15 text-white hover:bg-white/25'
                    }`}
                  >
                    {selfPlayer?.ready ? 'READY ✓' : 'SET READY'}
                  </button>
                )}
                {isHost && (
                  <button
                    type="button"
                    onClick={onStartRace}
                    className="flex items-center gap-2 px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-lg font-extrabold italic tracking-[0.1em] uppercase cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    START RACE
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
