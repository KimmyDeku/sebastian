"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Volume2, Square, RotateCcw, MonitorPlay, Share2, MoreVertical, Plus, Trash2 } from "lucide-react";
import { Composer } from "@/components/Composer";
import { SebastianMark, type MarkState } from "@/components/SebastianMark";
import { Markdown } from "@/components/Markdown";
import { actions, useAccount, useData } from "@/lib/store";
import { formOfAddress, greeting } from "@/lib/address";
import { wantsDownload, downloadFor, isDownloadNote } from "@/lib/download";
import { comeBackAt } from "@/components/Paywall";
import { uid } from "@/lib/util";
import { api } from "@/lib/api";
import { localIntent, routeHref } from "@/lib/intent";
import { pendingAttachment, setPendingAttachment, type Attachment } from "@/lib/pending";
import { useSpeaker } from "@/lib/voice";
import type { Msg } from "@/lib/types";
import { SessionWindow, Pill, type SessionNote, type SessionMode } from "@/components/concierge/SessionWindow";
import { Mascot, MascotToggle } from "@/components/Mascot";
import { Avatar } from "@/components/shell/TopBar";
import { needsConnection, isConnected, connect, CONNECT_COPY } from "@/lib/connections";
import { useEmail } from "@/lib/gmail";
import { toast } from "@/components/ui/Toast";
import { wantsSession } from "@/lib/sessionIntent";

const STARTERS = ["Find a quiet café nearby", "I'm going to Cape Town for five days in December. I like food, beaches and museums, budget $1,000.", "Remind me to call my mother tomorrow at 6pm", "What should I cook for a lazy Sunday for four?"];

function ChatInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const acc = useAccount();
  const d = useData();
  const [chatId, setChatId] = useState<string | null>(sp.get("id"));
  const [busy, setBusy] = useState(false);
  const [full, setFull] = useState<string | null>(null); // a conversation that reached its length limit
  const [mark, setMark] = useState<MarkState>("idle");
  const endRef = useRef<HTMLDivElement>(null);
  const { speak, cancel, speaking } = useSpeaker();
  const sentPending = useRef(false);
  const [sessionRef, setSessionRef] = useState<string | null>(null); // the live session shown in the chat
  const [sessionMode, setSessionMode] = useState<SessionMode>("inline");
  const [stage, setStage] = useState<string[]>([]); // the trail while Sebastian reads and thinks
  const [menu, setMenu] = useState(false);
  const brief = useRef<{ cid: string; goal: string; answers: string[] } | null>(null); // questions Sebastian asked before starting
  const awaitingAnswer = useRef<string | null>(null); // a live session waiting for the user's answer
  const email = useEmail();

  useEffect(() => { if (sp.get("new")) { setChatId(null); router.replace("/chat"); } else setChatId(sp.get("id")); }, [sp, router]);
  const chat = d.chats.find((c) => c.id === chatId) || null;
  const msgs = chat?.messages || [];

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs.length, busy, sessionRef, stage.length]);
  // Switching to another conversation closes the browser view (it stays reachable from its message).
  const prevChat = useRef(chatId);
  useEffect(() => { if (prevChat.current && prevChat.current !== chatId) { setSessionRef(null); setStage([]); } prevChat.current = chatId; }, [chatId]);
  useEffect(() => setMark(speaking ? "speaking" : busy ? "thinking" : "idle"), [speaking, busy]);

  /** Things to do (book, find, add to calendar…) run in a live browser session the user can watch. */
  const startSession = useCallback(async (cid: string, goal: string, say?: string): Promise<boolean> => {
    setBusy(true); setStage(["Read your message", "Opening a secure browser"]);
    const profile = { name: acc ? `${acc.firstName} ${acc.surname}`.trim() : undefined, email: acc?.email, phone: acc?.phone, timezone: acc?.timezone };
    const r = await api<{ ref: string }>("/api/concierge/agent", { goal, profile });
    if (r.ok && r.ref) {
      actions.pushMsg(cid, { id: uid("m_"), role: "assistant", at: new Date().toISOString(), session: r.ref,
        content: `${say || `On it, ${formOfAddress(acc, d.prefs)}.`} You can watch me in the browser below; I'll check with you before anything is booked, paid or sent.` });
      setSessionRef(r.ref); setSessionMode("inline");
      setBusy(false); setStage([]);
      return true;
    }
    setBusy(false); setStage([]);
    if ((r as any).code === "paywall") return true; // the paywall window is already showing
    return false; // not connected or failed: answer normally instead
  }, [acc, d.prefs]);

  const onNote = useCallback((n: SessionNote) => {
    if (!chatId || !sessionRef) return;
    const prefix = n.kind === "approval" ? "" : n.kind === "question" ? "A quick question: " : n.kind === "human" ? "Your turn: " : "";
    actions.pushMsg(chatId, { id: uid("m_"), role: "assistant", at: new Date().toISOString(), session: sessionRef, content: prefix + n.text });
    awaitingAnswer.current = n.kind === "question" ? sessionRef : null;
    if (n.kind !== "done" && n.kind !== "stopped") setSessionMode((m) => (m === "min" ? "inline" : m));
  }, [chatId, sessionRef]);

  /** Before browsing: does Sebastian need to ask anything? Returns true if this message was handled here. */
  const planTask = useCallback(async (cid: string, text: string, isAnswer: boolean): Promise<boolean> => {
    setBusy(true); setStage(["Reading your message"]);
    const b = isAnswer && brief.current?.cid === cid ? brief.current : { cid, goal: text, answers: [] as string[] };
    if (isAnswer) b.answers.push(text);
    const r = await api<{ ready: boolean; ask?: string; goal: string; say?: string }>("/api/concierge/brief", {
      goal: b.goal, answers: b.answers, today: new Date().toISOString().slice(0, 10), timezone: acc?.timezone,
    });
    if (r.ok && !r.ready && r.ask) {
      brief.current = b;
      actions.pushMsg(cid, { id: uid("m_"), role: "assistant", at: new Date().toISOString(), content: r.ask });
      setBusy(false); setStage([]);
      return true;
    }
    brief.current = null;
    const goal = r.ok ? r.goal : [b.goal, ...b.answers].join(". ");
    return startSession(cid, goal, r.ok ? r.say : undefined);
  }, [acc, startSession]);

  const ask = useCallback(async (cid: string, history: Msg[], att: Attachment | null) => {
    const last = history[history.length - 1];
    // A request that needs one of their apps: say so once in this chat, with a button to connect it.
    const need = last?.role === "user" ? needsConnection(last.content) : null;
    if (need && !history.some((m) => m.connect === need) && !(await isConnected(need, email))) {
      actions.pushMsg(cid, { id: uid("m_"), role: "assistant", at: new Date().toISOString(), connect: need, content: CONNECT_COPY[need](formOfAddress(acc, d.prefs)) });
    }
    if (!att && last?.role === "user") {
      // 1) The live browser asked a question: this message is the answer.
      const waiting = awaitingAnswer.current;
      if (waiting) {
        awaitingAnswer.current = null;
        setBusy(true); setStage(["Passing your answer to the browser"]);
        const r = await api<any>(`/api/concierge/sessions/${waiting}/answer`, { answer: last.content });
        setBusy(false); setStage([]);
        if (r.ok) { setSessionRef(waiting); setSessionMode((m) => (m === "min" ? "inline" : m)); return; }
      }
      // 2) Answers to the questions Sebastian asked before starting, or 3) a new task to do.
      if (brief.current?.cid === cid && await planTask(cid, last.content, true)) return;
      if (wantsSession(last.content) && await planTask(cid, last.content, false)) return;
    }
    setBusy(true); setStage(["Reading your message"]);
    const think = setTimeout(() => setStage(["Read your message", "Thinking it through"]), 900);
    const now = new Date();
    const context = {
      address: formOfAddress(acc, d.prefs), timezone: acc?.timezone, today: now.toISOString().slice(0, 10),
      localTime: now.toLocaleString("en-GB", { timeZone: acc?.timezone }),
      schedule: d.schedule.filter((e) => new Date(e.start) > now).slice(0, 8).map((e) => ({ title: e.title, start: e.start, kind: e.kind })),
      cookbook: d.cookbook.length, plans: d.plans.filter((p) => !p.archived).map((p) => ({ name: p.name, target: p.target, saved: p.deposits.reduce((s, x) => s + x.amount, 0) })),
    };
    const payload = history.map((m, i) => ({ role: m.role, content: m.content, ...(i === history.length - 1 && att ? { attachment: att } : {}) }));
    const r = await api<{ reply: string; route?: string; params?: any; actionLabel?: string }>("/api/chat", { messages: payload, context, conversation_id: cid });
    let msg: Msg;
    if (r.ok) {
      const actionsList = r.route ? [{ label: r.actionLabel || "Open " + r.route, href: routeHref(r.route, r.params) }] : undefined;
      msg = { id: uid("m_"), role: "assistant", content: r.reply || "…", at: new Date().toISOString(), actions: actionsList };
      if (d.prefs.voiceReplies) speak(r.reply, d.prefs.voiceName);
    } else if ((r as any).code === "chat_conversation_limit" || (r as any).code === "paywall") {
      const conv = (r as any).code === "chat_conversation_limit";
      if (conv) setFull(cid);
      msg = { id: uid("m_"), role: "assistant", at: new Date().toISOString(), content: conv
        ? "This conversation has reached its length limit. Please start a new chat to continue; I'll still remember what matters about you."
        : (r as any).resets_at
          ? `Thank you for chatting with me today. You've used today's ${(r as any).usage?.limit || 25} free messages. Please come back after ${comeBackAt((r as any).resets_at)}, or switch to Premium to keep talking now.`
          : (r as any).error || "You've used your free messages for today. Unlock Sebastian Premium to keep chatting." } as Msg;
    } else if ((r as any).code === "signin" || (r as any).code === "sign_in_required") {
      // Only reached if the sign-in couldn't be renewed in the background and guest sessions are switched off.
      msg = { id: uid("m_"), role: "assistant", error: true, at: new Date().toISOString(),
        content: "I couldn't connect to my services from this device just now. Press Retry and I'll try again.",
        actions: [{ label: "Reconnect my account", href: `/login?next=${encodeURIComponent(`/chat?id=${cid}`)}` }] };
    } else {
      const last = history[history.length - 1]?.content || "";
      const guess = localIntent(last);
      const offline = (r as any).offline;
      msg = {
        id: uid("m_"), role: "assistant", error: true, at: new Date().toISOString(),
        content: offline ? "You appear to be offline, so I can't reach my reasoning service. " + (guess ? "I can still open the right place for you." : "")
          : (r as any).code === "ai_unavailable" ? `My conversational service isn't configured yet: the server needs an ANTHROPIC_API_KEY. ${guess ? "In the meantime, this looks like something I can help with directly:" : "You can still use every suite from the menu."}`
          : `I couldn't complete that: ${r.error}`,
        actions: guess ? [{ label: guess.label, href: routeHref(guess.route, guess.params) }] : undefined,
      };
    }
    clearTimeout(think);
    actions.pushMsg(cid, msg);
    setBusy(false); setStage([]);
  }, [acc, d, speak, planTask, email]);

  // Message handed over from the home composer
  useEffect(() => {
    if (sp.get("pending") && chat && !sentPending.current && !busy) {
      const last = chat.messages[chat.messages.length - 1];
      if (last?.role === "user") { sentPending.current = true; const att = pendingAttachment; setPendingAttachment(null); ask(chat.id, chat.messages, att); router.replace(`/chat?id=${chat.id}`); }
    }
  }, [sp, chat, ask, busy, router]);

  const send = (text: string, att: Attachment | null) => {
    const m: Msg = { id: uid("m_"), role: "user", content: text, at: new Date().toISOString() };
    let cid = chatId;
    // "Download …": Sebastian saves the file to this device and says so, instead of asking the AI.
    if (wantsDownload(text) && !att) {
      const last = [...msgs].reverse().find((x) => x.role === "assistant" && !x.error && !isDownloadNote(x.content))?.content;
      if (!cid || !chat) { cid = actions.newChat(m); setChatId(cid); router.replace(`/chat?id=${cid}`); } else actions.pushMsg(cid, m);
      const id = cid;
      downloadFor(text, { lastReply: last }).catch(() => ({ ok: false, message: "I'm sorry, I couldn't make that download." }))
        .then((r) => actions.pushMsg(id, { id: uid("m_"), role: "assistant", content: r.message, at: new Date().toISOString() } as Msg));
      return;
    }
    if (!cid || !chat) { cid = actions.newChat(m); setChatId(cid); router.replace(`/chat?id=${cid}`); ask(cid, [m], att); }
    else { actions.pushMsg(cid, m); ask(cid, [...msgs, m], att); }
  };

  /** Retry: clear the failed replies at the end of the chat, then ask again (no pile of repeated errors). */
  const retry = () => {
    if (!chat || busy) return;
    const failed: string[] = [];
    for (let i = chat.messages.length - 1; i >= 0 && chat.messages[i].role === "assistant" && chat.messages[i].error; i--) failed.push(chat.messages[i].id);
    const hist = chat.messages.filter((m) => !failed.includes(m.id) && !m.error);
    if (hist[hist.length - 1]?.role !== "user") return;
    actions.dropMsgs(chat.id, failed);
    ask(chat.id, hist, null);
  };
  const lastFailed = msgs.length > 0 && msgs[msgs.length - 1].error ? msgs[msgs.length - 1].id : null;

  const share = async () => {
    if (!chat) return;
    const text = chat.messages.map((m) => `${m.role === "user" ? "Me" : "Sebastian"}: ${m.content}`).join("\n\n");
    try {
      if ((navigator as any).share) { await (navigator as any).share({ title: chat.title, text }); return; }
      await navigator.clipboard.writeText(text); toast.success("Conversation copied. Paste it wherever you like.");
    } catch {}
  };
  const doConnect = async (k: "gmail" | "calendar") => {
    try { await connect(k); if (k === "gmail") toast.success("Gmail connected. Ask me again and I'll take it from there."); }
    catch (e: any) { toast.error(e?.message || "That didn't connect."); }
  };
  const myName = acc ? `${acc.firstName} ${acc.surname}` : "Me";

  return (
    <div className="mx-auto w-full max-w-[860px] px-4 md:px-6 pt-3 lg:pt-5 flex flex-col min-h-[calc(100vh-4rem)] lg:min-h-[calc(100vh-4.5rem)]">
      {/* Title bar */}
      <div className="sticky top-16 lg:top-0 z-20 pb-3">
        <div className="glass rounded-2xl h-12 pl-4 pr-1.5 flex items-center gap-2">
          <h1 className="flex-1 min-w-0 truncate text-[14.5px] font-normal">{chat?.title || "New chat"}</h1>
          {chat && <button onClick={share} className="h-9 px-3.5 rounded-xl bg-paper border border-line text-[12.5px] inline-flex items-center gap-1.5 hover:bg-cream"><Share2 className="w-3.5 h-3.5" aria-hidden />Share</button>}
          <div className="relative">
            <button onClick={() => setMenu(!menu)} aria-label="Chat options" aria-expanded={menu} className="w-9 h-9 rounded-xl hover:bg-cream inline-flex items-center justify-center"><MoreVertical className="w-4 h-4" /></button>
            {menu && (
              <div className="absolute right-0 top-full mt-1.5 w-48 bg-paper border border-line rounded-2xl shadow-lift p-1.5 z-50 animate-fadeUp" onMouseLeave={() => setMenu(false)}>
                <button onClick={() => { setMenu(false); router.push("/chat?new=1"); }} className="w-full flex items-center gap-2.5 px-3 h-9 rounded-xl hover:bg-cream/60 text-[13px]"><Plus className="w-4 h-4" />New chat</button>
                {chat && <button onClick={() => { setMenu(false); if (confirm("Delete this conversation?")) { actions.deleteChat(chat.id); router.push("/chat?new=1"); } }} className="w-full flex items-center gap-2.5 px-3 h-9 rounded-xl hover:bg-cream/60 text-[13px] text-danger"><Trash2 className="w-4 h-4" />Delete chat</button>}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-5 pb-6" aria-live="polite">
        {msgs.length === 0 && (
          <div className="text-center pt-6 md:pt-10 flex flex-col items-center">
            <Mascot size={130} mood={busy ? "thinking" : "idle"} />
            <MascotToggle className="mt-1 text-muted" />
            <h2 className="t-h1 mt-4" suppressHydrationWarning>{greeting(acc, d.prefs)}</h2>
            <p className="text-muted mt-2">How may I be of service?</p>
            <div className="mt-7 grid sm:grid-cols-2 gap-2.5 text-left w-full">
              {STARTERS.map((x) => (
                <button key={x} onClick={() => send(x, null)} className="glass rounded-2xl p-4 text-[13.5px] hover:bg-cream/60">{x}</button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m) => m.role === "user" ? (
          <div key={m.id} className="flex justify-end items-start gap-2.5 animate-fadeUp">
            <div className="max-w-[78%] glass rounded-2xl rounded-tr-md px-4 py-2.5 text-[14.5px] whitespace-pre-wrap">{m.content}</div>
            <Avatar name={myName} size={32} />
          </div>
        ) : (
          <div key={m.id} className="flex gap-2.5 animate-fadeUp">
            <SebastianMark size={32} state={m.error ? "error" : "idle"} />
            <div className="flex-1 min-w-0">
              <div className={`inline-block max-w-full rounded-2xl rounded-tl-md px-4 py-3 text-[14.5px] leading-relaxed ${m.error ? "bg-[#FBF5EA] border border-[#EBD7AE] text-ink" : "bg-ink text-white [&_code]:text-ink"}`}>
                <Markdown text={m.content} />
                {m.actions && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {m.actions.map((a) => (
                      <Link key={a.href} href={a.href} className={`inline-flex items-center gap-2 h-9 px-4 rounded-pill text-[13px] ${m.error ? "bg-ink text-white" : "bg-paper text-ink hover:bg-cream"}`}>{a.label}<ArrowRight className="w-4 h-4" aria-hidden /></Link>
                    ))}
                  </div>
                )}
              </div>
              {m.connect && (
                <div className="mt-2"><button onClick={() => doConnect(m.connect!)} className="inline-flex items-center gap-2.5 h-11 px-5 rounded-pill bg-paper shadow-soft border border-line text-[13.5px] hover:bg-cream"><GoogleG />Connect {m.connect === "gmail" ? "Gmail" : "Google Calendar"}</button></div>
              )}
              {m.session && m.session !== sessionRef && (
                <div className="mt-2"><button onClick={() => { setSessionRef(m.session!); setSessionMode("inline"); }} className="inline-flex items-center gap-2 h-9 px-4 rounded-pill glass text-[12.5px] hover:bg-cream"><MonitorPlay className="w-4 h-4 text-gold" aria-hidden />Show Sebastian's browser</button></div>
              )}
              <div className="flex gap-1 mt-1 ml-1">
                <button onClick={() => (speaking ? cancel() : speak(m.content, d.prefs.voiceName))} className="text-[11.5px] text-muted hover:text-ink inline-flex items-center gap-1 h-7 px-2 rounded-full hover:bg-cream/70">
                  {speaking ? <Square className="w-3 h-3" /> : <Volume2 className="w-3.5 h-3.5" />}{speaking ? "Stop" : "Read aloud"}
                </button>
                {m.error && m.id === lastFailed && <button onClick={retry} disabled={busy} className="text-[11.5px] text-muted hover:text-ink inline-flex items-center gap-1 h-7 px-2 rounded-full hover:bg-cream/70"><RotateCcw className="w-3.5 h-3.5" />Retry</button>}
              </div>
            </div>
          </div>
        ))}

        {/* The live browser, right in the conversation */}
        {sessionRef && (
          <div className="pl-[42px]">
            <SessionWindow key={sessionRef} sref={sessionRef} onNote={onNote} mode={sessionMode} setMode={setSessionMode} onClose={() => setSessionRef(null)} />
          </div>
        )}

        {busy && (
          <div className="flex gap-2.5 items-start" role="status">
            <SebastianMark size={32} state="thinking" />
            <ol className="flex flex-col gap-1.5 items-start" aria-label="What Sebastian is doing">
              {stage.map((x, i) => <li key={x}><Pill state={i === stage.length - 1 ? "running" : "done"}>{i === stage.length - 1 ? `${x}…` : x}</Pill></li>)}
            </ol>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="sticky bottom-16 lg:bottom-0 pb-3 pt-3">
        {/* Soft blur behind the chat box, so the conversation fades out under it instead of showing through */}
        <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-4 bottom-0 backdrop-blur-md [mask-image:linear-gradient(to_top,black_55%,transparent)]" />
        <div className="relative">
        {full && full === chatId ? (
          <div className="glass rounded-2xl p-4 flex flex-wrap items-center gap-3" role="status">
            <p className="text-[13.5px] flex-1 min-w-[200px]">This conversation is full. Start a new chat to keep going.</p>
            <button onClick={() => { setFull(null); setChatId(null as any); router.push("/chat"); }} className="h-10 px-5 rounded-pill bg-ink text-white text-[14px]">Start a new chat</button>
          </div>
        ) : (
          <Composer onSend={send} busy={busy} autoFocus shuffle />
        )}
        </div>
      </div>
    </div>
  );
}

function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export default function ChatPage() {
  return <Suspense><ChatInner /></Suspense>;
}
