import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChatMessage, SystemState } from './App';

export function ChatPanel({ messages, systemState, reducedMotion = false }: { messages: ChatMessage[], systemState: SystemState, reducedMotion?: boolean }) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth' });
  }, [messages, reducedMotion]);

  return (
    <div role="log" aria-label="Conversation" className="flex flex-col gap-4 h-full overflow-y-auto pr-4 pb-32 pt-10 custom-scrollbar pointer-events-auto mask-image-both">
      <AnimatePresence initial={false}>
        {messages.map((msg, i) => (
          <motion.div
            key={i}
            initial={reducedMotion ? false : { opacity: 0, x: msg.role === 'user' ? 20 : -20 }}
            animate={{ opacity: 1, x: 0 }}
            className={`flex flex-col max-w-[85%] ${msg.role === 'user' ? 'self-end items-end' : 'self-start items-start'}`}
          >
            <div className={`text-[10px] mb-1 font-mono tracking-widest ${msg.role === 'user' ? 'text-cyan-400/50' : 'text-cyan-400/50'}`}>
              {msg.role === 'user' ? 'USER_DIRECTIVE' : 'A.D.V.I.S.'} // {new Date(msg.timestamp).toLocaleTimeString([], { hour12: false })}
            </div>
            <div className={`p-3 rounded-lg backdrop-blur-md border ${
              msg.role === 'user' 
                ? 'bg-cyan-950/40 border-cyan-500/30 text-cyan-50 rounded-tr-none shadow-[0_0_15px_rgba(0,255,255,0.1)]' 
                : 'bg-black/40 border-cyan-500/20 text-cyan-100 rounded-tl-none border-l-2 border-l-cyan-400 shadow-[0_0_15px_rgba(0,255,255,0.05)]'
            }`}>
              {msg.image && (
                <img src={msg.image.content} alt="User Upload" className="max-w-full rounded-md mb-2 max-h-48 object-contain" />
              )}
              <p className="break-words text-sm leading-relaxed whitespace-pre-wrap">
                {msg.content}
              </p>
            </div>
          </motion.div>
        ))}
        
        {systemState === 'LISTENING' && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0 }}
            className="self-start max-w-[85%]"
          >
            <div className="text-[10px] mb-1 font-mono tracking-widest text-cyan-400/50">A.D.V.I.S. // AUDIO INPUT</div>
            <div className="p-3 rounded-lg bg-black/40 border border-cyan-500/20 text-cyan-400 border-l-2 border-l-cyan-400 rounded-tl-none flex items-center gap-2">
              <span className="text-sm font-mono tracking-widest animate-pulse">Listening...</span>
            </div>
          </motion.div>
        )}

        {systemState === 'THINKING' && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0 }}
            className="self-start max-w-[85%]"
          >
            <div className="text-[10px] mb-1 font-mono tracking-widest text-orange-400/50">A.D.V.I.S. // PROCESSING</div>
            <div className="p-3 rounded-lg bg-black/40 border border-orange-500/20 text-orange-400 border-l-2 border-l-orange-400 rounded-tl-none flex items-center gap-2">
              <span className="text-sm font-mono tracking-widest animate-pulse">Analyzing...</span>
              <div className="w-1.5 h-1.5 bg-orange-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
              <div className="w-1.5 h-1.5 bg-orange-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
              <div className="w-1.5 h-1.5 bg-orange-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <div ref={endRef} className="h-4 shrink-0" />
    </div>
  );
}
