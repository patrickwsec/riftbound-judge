"use client";

import { useState, useRef, useEffect, useCallback } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
  imageBase64?: string;
  imageMimeType?: string;
  imagePreviewUrl?: string;
}

interface Chat {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
}

const PLACEHOLDER_QUESTIONS = [
  "Can I attack this battlefield?",
  "What happens when these two units fight?",
  "Can I play this reaction here?",
  "Is this move legal?",
];

export default function Home() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [image, setImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [placeholder, setPlaceholder] = useState(PLACEHOLDER_QUESTIONS[0]);
  const [imageError, setImageError] = useState<string | null>(null);

  const SUPPORTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
  const MAX_IMAGE_MB = 5;

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Rotate placeholder text
  useEffect(() => {
    let i = 0;
    const interval = setInterval(() => {
      i = (i + 1) % PLACEHOLDER_QUESTIONS.length;
      setPlaceholder(PLACEHOLDER_QUESTIONS[i]);
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Load chats from localStorage on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem("riftbound-chats");
      const activeId = localStorage.getItem("riftbound-active-chat");
      if (!raw) return;
      const parsed: Chat[] = JSON.parse(raw);
      // Reconstruct ephemeral preview URLs from stored base64
      const restored = parsed.map((chat) => ({
        ...chat,
        messages: chat.messages.map((m) => ({
          ...m,
          imagePreviewUrl:
            m.imageBase64 && m.imageMimeType
              ? `data:${m.imageMimeType};base64,${m.imageBase64}`
              : undefined,
        })),
      }));
      setChats(restored);
      if (activeId) {
        const active = restored.find((c) => c.id === activeId);
        if (active) {
          setActiveChatId(activeId);
          setMessages(active.messages);
        }
      }
    } catch {
      // Corrupted storage — start fresh
    }
  }, []);

  // Persist chats to localStorage whenever they change
  useEffect(() => {
    if (chats.length === 0) return;
    try {
      // Strip blob preview URLs before saving (they don't survive reload)
      const toSave = chats.map((chat) => ({
        ...chat,
        messages: chat.messages.map(({ imagePreviewUrl: _, ...rest }) => rest),
      }));
      localStorage.setItem("riftbound-chats", JSON.stringify(toSave));
    } catch {
      // Quota exceeded — silently ignore
    }
  }, [chats]);

  // Keep active chat's messages in sync
  useEffect(() => {
    if (!activeChatId) return;
    setChats((prev) =>
      prev.map((c) => {
        if (c.id !== activeChatId) return c;
        const title =
          messages.find((m) => m.role === "user")?.content.slice(0, 45) ||
          c.title;
        return { ...c, messages, title };
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  // Persist active chat id
  useEffect(() => {
    if (activeChatId) {
      localStorage.setItem("riftbound-active-chat", activeChatId);
    }
  }, [activeChatId]);

  const handleImageSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = "";

      if (!SUPPORTED_IMAGE_TYPES.includes(file.type)) {
        setImageError("Unsupported format. Please use JPEG, PNG, GIF, or WebP.");
        return;
      }
      if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
        setImageError(`Image too large. Maximum size is ${MAX_IMAGE_MB}MB.`);
        return;
      }

      setImageError(null);
      const previewUrl = URL.createObjectURL(file);
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = (event.target?.result as string).split(",")[1];
        setImage({ base64, mimeType: file.type, previewUrl });
      };
      reader.readAsDataURL(file);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const removeImage = useCallback(() => {
    if (image?.previewUrl) URL.revokeObjectURL(image.previewUrl);
    setImage(null);
  }, [image]);

  const handleSubmit = useCallback(async () => {
    const trimmed = input.trim();
    if (!trimmed && !image) return;
    if (isLoading) return;

    // Create a new chat if we don't have an active one
    let chatId = activeChatId;
    if (!chatId) {
      chatId = (crypto.randomUUID?.() ??
        `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
      const newChat: Chat = {
        id: chatId,
        title: (trimmed || "Board state").slice(0, 45),
        messages: [],
        createdAt: Date.now(),
      };
      setChats((prev) => [newChat, ...prev]);
      setActiveChatId(chatId);
    }

    const userMessage: Message = {
      role: "user",
      content: trimmed || "What do you see in this board state?",
      imageBase64: image?.base64,
      imageMimeType: image?.mimeType,
      imagePreviewUrl: image?.previewUrl,
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput("");
    setImage(null);
    setIsLoading(true);

    // Placeholder for streaming assistant message
    const assistantPlaceholder: Message = {
      role: "assistant",
      content: "",
    };
    setMessages([...newMessages, assistantPlaceholder]);

    try {
      const res = await fetch("/api/judge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: newMessages.map((m) => ({
            role: m.role,
            content: m.content,
            imageBase64: m.imageBase64,
            imageMimeType: m.imageMimeType,
          })),
        }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!res.body) throw new Error("No response body");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6);
          if (data === "[DONE]") break;

          try {
            const parsed = JSON.parse(data);
            if (parsed.error) throw new Error(parsed.error);
            if (parsed.text) {
              accumulated += parsed.text;
              setMessages((prev) => {
                const updated = [...prev];
                updated[updated.length - 1] = {
                  role: "assistant",
                  content: accumulated,
                };
                return updated;
              });
            }
          } catch (e) {
            // Only swallow JSON parse errors; re-throw real API errors
            if (!(e instanceof SyntaxError)) throw e;
          }
        }
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Something went wrong";
      setMessages((prev) => {
        const updated = [...prev];
        updated[updated.length - 1] = {
          role: "assistant",
          content: `Error: ${message}. Please check your ANTHROPIC_API_KEY and try again.`,
        };
        return updated;
      });
    } finally {
      setIsLoading(false);
    }
  }, [input, image, messages, isLoading]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [handleSubmit]
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          e.preventDefault();
          const file = item.getAsFile();
          if (!file) continue;
          if (!SUPPORTED_IMAGE_TYPES.includes(file.type)) {
            setImageError("Unsupported format. Please use JPEG, PNG, GIF, or WebP.");
            break;
          }
          if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
            setImageError(`Image too large. Maximum size is ${MAX_IMAGE_MB}MB.`);
            break;
          }
          setImageError(null);
          const previewUrl = URL.createObjectURL(file);
          const reader = new FileReader();
          reader.onload = (event) => {
            const base64 = (event.target?.result as string).split(",")[1];
            setImage({ base64, mimeType: file.type, previewUrl });
          };
          reader.readAsDataURL(file);
          break;
        }
      }
    },
    []
  );

  const clearChat = useCallback(() => {
    setMessages([]);
    setInput("");
    setImage(null);
    setActiveChatId(null);
    localStorage.removeItem("riftbound-active-chat");
  }, []);

  const loadChat = useCallback((chat: Chat) => {
    setMessages(chat.messages);
    setActiveChatId(chat.id);
    setInput("");
    setImage(null);
    setHistoryOpen(false);
  }, []);

  const deleteChat = useCallback(
    (id: string) => {
      setChats((prev) => {
        const next = prev.filter((c) => c.id !== id);
        try {
          const toSave = next.map((chat) => ({
            ...chat,
            messages: chat.messages.map(
              ({ imagePreviewUrl: _, ...rest }) => rest
            ),
          }));
          localStorage.setItem("riftbound-chats", JSON.stringify(toSave));
        } catch {}
        return next;
      });
      if (id === activeChatId) clearChat();
    },
    [activeChatId, clearChat]
  );

  return (
    <div className="flex flex-col h-screen bg-rift-dark">
      {/* History drawer */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 flex animate-fade-in">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setHistoryOpen(false)}
          />
          {/* Panel */}
          <div className="relative w-80 max-w-[85vw] glass-panel border-r border-rift-gold/20 flex flex-col h-full z-10 shadow-[4px_0_24px_rgba(0,0,0,0.8)]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-rift-gold/20 bg-gradient-to-b from-rift-gold/5 to-transparent">
              <span className="text-rift-gold font-bold text-sm tracking-widest drop-shadow-[0_0_8px_rgba(200,155,60,0.5)]">
                CASE HISTORY
              </span>
              <button
                onClick={() => setHistoryOpen(false)}
                className="text-gray-500 hover:text-gray-300 transition-colors"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-2">
              {chats.length === 0 ? (
                <p className="text-gray-600 text-sm text-center mt-8 px-4">
                  No cases yet
                </p>
              ) : (
                chats.map((chat) => (
                  <div
                    key={chat.id}
                    className={`group flex items-center gap-2 px-3 py-2.5 mx-2 rounded-lg cursor-pointer transition-colors ${
                      chat.id === activeChatId
                        ? "bg-rift-dark border border-rift-border"
                        : "hover:bg-rift-dark"
                    }`}
                    onClick={() => loadChat(chat)}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-gray-200 text-sm truncate">
                        {chat.title}
                      </p>
                      <p className="text-gray-600 text-xs mt-0.5">
                        {new Date(chat.createdAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteChat(chat.id);
                      }}
                      className="flex-none opacity-0 group-hover:opacity-100 text-gray-600 hover:text-red-400 transition-all p-1"
                      title="Delete case"
                    >
                      <TrashIcon />
                    </button>
                  </div>
                ))
              )}
            </div>
            <div className="p-3 border-t border-rift-border">
              <button
                onClick={clearChat}
                className="w-full py-2 rounded-lg border border-rift-border text-gray-400 hover:text-rift-gold hover:border-rift-gold text-sm transition-colors"
              >
                + New case
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="flex-none border-b border-rift-gold/20 glass-panel px-4 py-4 sticky top-0 z-40">
        <div className="flex items-center justify-between max-w-2xl mx-auto">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setHistoryOpen(true)}
              className="text-gray-400 hover:text-rift-gold transition-all duration-300 hover:drop-shadow-[0_0_8px_rgba(200,155,60,0.5)] hover:scale-105 active:scale-95"
              title="Case history"
            >
              <HistoryIcon />
            </button>
            <div>
              <h1 className="text-rift-gold font-bold text-xl leading-tight tracking-widest drop-shadow-[0_0_10px_rgba(200,155,60,0.4)]">
                RIFTBOUND JUDGE
              </h1>
              <p className="text-gray-400 text-xs font-medium tracking-wide">Powered by Claude AI</p>
            </div>
          </div>
          {messages.length > 0 && (
            <button
              onClick={clearChat}
              className="text-rift-gold-light hover:text-white text-xs font-semibold px-4 py-1.5 rounded-full border border-rift-gold/30 hover:border-rift-gold/80 hover:bg-rift-gold/10 transition-all duration-300 shadow-[0_0_10px_rgba(200,155,60,0.1)] hover:shadow-[0_0_15px_rgba(200,155,60,0.3)]"
            >
              NEW CASE
            </button>
          )}
        </div>
      </header>

      {/* Messages */}
      <main className="flex-1 overflow-y-auto px-4 py-6 custom-scrollbar-wrapper">
        <div className="max-w-2xl mx-auto space-y-6">
          {messages.length === 0 ? (
            <EmptyState />
          ) : (
            messages.map((msg, i) => (
              <div key={i} className="animate-slide-up" style={{ animationDelay: `${Math.min(i * 0.05, 0.5)}s`, animationFillMode: 'both' }}>
                <MessageBubble message={msg} />
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
      </main>

      {/* Input Area */}
      <footer className="flex-none border-t border-rift-gold/20 glass-panel px-4 py-4 pb-safe z-40 bg-gradient-to-t from-black/50 to-transparent">
        <div className="max-w-2xl mx-auto">
          {/* Image preview */}
          {image && (
            <div className="mb-3 relative inline-block animate-slide-up">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.previewUrl}
                alt="Board photo"
                className="h-20 w-20 object-cover rounded-xl border-2 border-rift-gold/50 shadow-[0_0_15px_rgba(200,155,60,0.3)]"
              />
              <button
                onClick={removeImage}
                className="absolute -top-2 -right-2 w-6 h-6 bg-red-500/80 hover:bg-red-500 rounded-full flex items-center justify-center text-white text-sm transition-all shadow-lg hover:scale-110 active:scale-95 backdrop-blur-md"
              >
                ×
              </button>
            </div>
          )}

          <div className="flex items-end gap-3">
            {/* Camera button */}
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex-none w-12 h-12 flex items-center justify-center rounded-2xl glass-panel border border-rift-gold/30 hover:border-rift-gold hover:text-rift-gold hover:shadow-[0_0_15px_rgba(200,155,60,0.4)] text-gray-400 transition-all duration-300 hover:scale-105 active:scale-95"
              title="Add board photo"
            >
              <CameraIcon />
            </button>

            {/* Text input */}
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={placeholder}
              rows={1}
              className="flex-1 bg-black/40 border border-rift-gold/20 rounded-2xl px-4 py-3 text-sm md:text-base text-gray-100 placeholder-gray-500 resize-none focus:outline-none focus:border-rift-gold focus:ring-2 focus:ring-rift-gold/30 focus:shadow-[0_0_20px_rgba(200,155,60,0.2)] transition-all duration-300 min-h-[48px]"
              style={{ fieldSizing: "content" } as React.CSSProperties}
            />

            {/* Send button */}
            <button
              onClick={handleSubmit}
              disabled={isLoading || (!input.trim() && !image)}
              className="flex-none w-12 h-12 flex items-center justify-center rounded-2xl bg-gradient-to-br from-rift-gold to-[#A07020] hover:from-yellow-400 hover:to-rift-gold disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:scale-100 text-black font-bold transition-all duration-300 shadow-[0_0_15px_rgba(200,155,60,0.4)] hover:shadow-[0_0_25px_rgba(200,155,60,0.6)] hover:scale-105 active:scale-95"
            >
              {isLoading ? <SpinnerIcon /> : <SendIcon />}
            </button>
          </div>

          {imageError ? (
            <p className="text-center text-red-400 text-xs mt-3">{imageError}</p>
          ) : (
            <p className="text-center text-gray-400 font-medium text-xs mt-3 tracking-wide drop-shadow-md">
              Photo the board <span className="text-rift-gold/50 mx-1">•</span> Ask your question <span className="text-rift-gold/50 mx-1">•</span> Get an official ruling
            </p>
          )}
        </div>

        {/* Hidden file input — accepts camera on mobile */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleImageSelect}
          className="hidden"
        />
      </footer>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <div className="w-16 h-16 mb-4 rounded-2xl bg-rift-panel border border-rift-border flex items-center justify-center">
        <svg
          className="w-8 h-8 text-rift-gold"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M12 3v1m0 16v1M4.22 4.22l.71.71m12.02 12.02.71.71M1 12h2m18 0h2M4.22 19.78l.71-.71M18.36 5.64l.71-.71"
          />
          <circle cx="12" cy="12" r="4" strokeWidth={1.5} />
        </svg>
      </div>
      <h2 className="text-rift-gold-light font-semibold text-xl mb-2">
        Ready to Judge
      </h2>
      <p className="text-gray-500 text-sm max-w-xs leading-relaxed mb-6">
        Photo your board state and ask any rules question. Get instant rulings
        based on the official Riftbound ruleset.
      </p>
      <div className="space-y-2 text-left w-full max-w-xs">
        {[
          "Take a photo of your board",
          "Type your rules question",
          "Get an authoritative ruling",
        ].map((step, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="w-6 h-6 rounded-full border border-rift-gold text-rift-gold text-xs flex items-center justify-center flex-none">
              {i + 1}
            </div>
            <span className="text-gray-400 text-sm">{step}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "user";
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className={`flex w-full ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`group relative max-w-[85%] sm:max-w-[75%] px-5 py-4 ${
          isUser
            ? "bg-gradient-to-br from-rift-blue to-[#102A5A] rounded-2xl rounded-tr-sm shadow-[0_4px_20px_rgba(30,64,128,0.4)] border border-rift-blue-light/20"
            : "glass-panel rounded-2xl rounded-tl-sm border border-rift-gold/20 relative overflow-hidden"
        }`}
      >
        {/* Glow accent for assistant */}
        {!isUser && (
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-rift-gold/40 to-transparent opacity-50"></div>
        )}

        {/* Image preview in message */}
        {message.imagePreviewUrl && (
          <div className="mb-3 animate-fade-in">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={message.imagePreviewUrl}
              alt="Board photo"
              className="max-w-full rounded-xl max-h-56 object-contain border border-white/10 shadow-lg"
            />
          </div>
        )}

        {/* Message content */}
        {message.content ? (
          <div
            className={`text-[15px] leading-relaxed whitespace-pre-wrap font-medium ${
              isUser ? "text-white" : "text-gray-200"
            }`}
          >
            {isUser ? (
              message.content
            ) : (
              <FormattedResponse text={message.content} />
            )}
          </div>
        ) : (
          <div className="flex gap-1.5 items-center py-2 h-6 px-1 w-12">
            <span className="w-2 h-2 rounded-full bg-rift-gold shadow-[0_0_8px_rgba(200,155,60,0.8)] animate-bounce [animation-delay:-0.3s]" />
            <span className="w-2 h-2 rounded-full bg-rift-gold shadow-[0_0_8px_rgba(200,155,60,0.8)] animate-bounce [animation-delay:-0.15s]" />
            <span className="w-2 h-2 rounded-full bg-rift-gold shadow-[0_0_8px_rgba(200,155,60,0.8)] animate-bounce" />
          </div>
        )}

        {/* Copy button for assistant messages */}
        {!isUser && message.content && (
          <button
            onClick={handleCopy}
            className="absolute bottom-2 right-2 text-gray-600 hover:text-rift-gold transition-colors text-xs px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100"
            title="Copy ruling"
          >
            {copied ? "Copied!" : <CopyIcon />}
          </button>
        )}
      </div>
    </div>
  );
}

// Render the judge's response with basic formatting
function FormattedResponse({ text }: { text: string }) {
  const lines = text.split("\n");

  return (
    <>
      {lines.map((line, i) => {
        // Bold text wrapped in **
        const parts = line.split(/(\*\*[^*]+\*\*)/g).map((part, j) => {
          if (part.startsWith("**") && part.endsWith("**")) {
            return (
              <strong key={j} className="text-rift-gold-light font-semibold">
                {part.slice(2, -2)}
              </strong>
            );
          }
          return part;
        });

        // Headers
        if (line.startsWith("### ")) {
          return (
            <p key={i} className="font-semibold text-rift-gold mt-2 mb-0.5">
              {line.slice(4)}
            </p>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <p key={i} className="font-bold text-rift-gold mt-2 mb-1">
              {line.slice(3)}
            </p>
          );
        }

        // Bullet points
        if (line.startsWith("- ")) {
          return (
            <p key={i} className="flex gap-2 ml-1">
              <span className="text-rift-gold mt-0.5 flex-none">·</span>
              <span>{parts.slice(1)}</span>
            </p>
          );
        }

        // Empty line = spacer
        if (!line.trim()) {
          return <div key={i} className="h-2" />;
        }

        return <p key={i}>{parts}</p>;
      })}
    </>
  );
}

function CameraIcon() {
  return (
    <svg
      className="w-5 h-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"
      />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M3.478 2.405a.75.75 0 00-.926.94l2.432 7.905H13.5a.75.75 0 010 1.5H4.984l-2.432 7.905a.75.75 0 00.926.94 60.519 60.519 0 0018.445-8.986.75.75 0 000-1.218A60.517 60.517 0 003.478 2.405z" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg
      className="w-4 h-4 animate-spin"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
      />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
      />
    </svg>
  );
}
