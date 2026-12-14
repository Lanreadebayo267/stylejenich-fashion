
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import './HelixChat.css';

type EvidenceItem = {
  source: string;
  quote: string;
};

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  sources?: string[];
  evidence?: EvidenceItem[];
  answerable?: boolean;
};

type ChatResponse = {
  conversation_id: string;
  answer: string;
  answerable: boolean;
  sources: string[];
  evidence: EvidenceItem[];
};

const WELCOME_MESSAGE: ChatMessage = {
  role: 'assistant',
  content:
    "Hello! Welcome to StyleJenich Fashion. I'm HELIX, your fashion assistant. I can help you explore our collections, understand custom orders, and answer questions about our services. How can I help you today?",
};

async function getErrorMessage(response: Response): Promise<string> {
  try {
    const data = await response.json();
    return typeof data.detail === 'string'
      ? data.detail
      : 'Something went wrong. Please try again.';
  } catch {
    return 'Unable to connect to the assistant. Please try again.';
  }
}

function HelixChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');

  const conversationPromise = useRef<Promise<string> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const ensureConversation = async (): Promise<string> => {
    if (conversationId) return conversationId;

    if (conversationPromise.current) {
      return conversationPromise.current;
    }

    setIsConnecting(true);
    setError('');

    const promise = (async () => {
      // Restore the previous conversation when possible.
      const savedId = localStorage.getItem('helix_conversation_id');

      if (savedId) {
        const historyResponse = await fetch(
          `/api/v1/conversations/${encodeURIComponent(savedId)}/messages`
        );

        if (historyResponse.ok) {
          const history = await historyResponse.json();

          const restoredMessages: ChatMessage[] =
            history.messages?.map(
              (message: {
                role: string;
                content: string;
              }) => ({
                role: message.role as 'user' | 'assistant',
                content: message.content,
              })
            ) ?? [];

          setConversationId(savedId);
          setMessages(
            restoredMessages.length > 0
              ? restoredMessages
              : [WELCOME_MESSAGE]
          );

          return savedId;
        }

        if (historyResponse.status !== 404) {
          throw new Error(await getErrorMessage(historyResponse));
        }

        localStorage.removeItem('helix_conversation_id');
      }

      // Create a new conversation if none exists.
      const response = await fetch('/api/v1/conversations', {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error(await getErrorMessage(response));
      }

      const data: { conversation_id: string } = await response.json();

      localStorage.setItem('helix_conversation_id', data.conversation_id);
      setConversationId(data.conversation_id);
      setMessages([WELCOME_MESSAGE]);

      return data.conversation_id;
    })();

    conversationPromise.current = promise;

    try {
      return await promise;
    } finally {
      conversationPromise.current = null;
      setIsConnecting(false);
    }
  };

  const openChat = () => {
    setIsOpen(true);

    void ensureConversation().catch((err: unknown) => {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not connect to the assistant.'
      );
    });
  };

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const message = input.trim();

    if (!message || isSending || isConnecting) return;

    setInput('');
    setError('');

    setMessages((previous) => [
      ...previous,
      { role: 'user', content: message },
    ]);

    setIsSending(true);

    try {
      const activeConversationId = await ensureConversation();

      const response = await fetch('/api/v1/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          conversation_id: activeConversationId,
          message,
        }),
      });

      if (!response.ok) {
        throw new Error(await getErrorMessage(response));
      }

      const data: ChatResponse = await response.json();

      setMessages((previous) => [
        ...previous,
        {
          role: 'assistant',
          content: data.answer,
          sources: data.sources ?? [],
          evidence: data.evidence ?? [],
          answerable: data.answerable,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Your message could not be sent. Please try again.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  return (
    <div className="helix-chat">
      {isOpen && (
        <section
          className="helix-chat__window"
          aria-label="StyleJenich AI fashion assistant"
        >
          <div className="helix-chat__header">
            <div className="helix-chat__brand">
              <div className="helix-chat__brand-mark">S</div>
              <div>
                <h2>StyleJenich Assistant</h2>
                <span>
                  <span className="helix-chat__status-dot" />
                  Your Fashion Concierge
                </span>
              </div>
            </div>

            <button
              className="helix-chat__close"
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close chat"
            >
              ×
            </button>
          </div>

          <div className="helix-chat__messages">
            {isConnecting && messages.length === 0 && (
              <p className="helix-chat__connection">
                Connecting to your fashion assistant...
              </p>
            )}

            {messages.map((message, index) => (
              <div
                className={`helix-chat__message helix-chat__message--${message.role}`}
                key={`${message.role}-${index}`}
              >
                <div className="helix-chat__bubble">
                  {message.content}
                </div>

                {message.role === 'assistant' &&
                  message.answerable === false && (
                    <p className="helix-chat__notice">
                      I couldn't find a reliable answer in the available
                      business information. Please contact StyleJenich
                      directly for confirmation.
                    </p>
                  )}

                {message.role === 'assistant' &&
                  message.sources &&
                  message.sources.length > 0 && (
                    <details className="helix-chat__details">
                      <summary>View information sources</summary>
                      <div className="helix-chat__sources">
                        {message.sources.map((source) => (
                          <span key={source}>{source}</span>
                        ))}
                      </div>
                    </details>
                  )}

                {message.role === 'assistant' &&
                  message.evidence &&
                  message.evidence.length > 0 && (
                    <details className="helix-chat__details">
                      <summary>View supporting evidence</summary>
                      <div className="helix-chat__evidence">
                        {message.evidence.map((item, evidenceIndex) => (
                          <div key={`${item.source}-${evidenceIndex}`}>
                            <strong>{item.source}</strong>
                            <blockquote>{item.quote}</blockquote>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
              </div>
            ))}

            {isSending && (
              <div className="helix-chat__message helix-chat__message--assistant">
                <div className="helix-chat__bubble helix-chat__typing">
                  HELIX is thinking...
                </div>
              </div>
            )}

            {error && (
              <div className="helix-chat__error" role="alert">
                {error}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          <form className="helix-chat__form" onSubmit={sendMessage}>
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about our fashion or services..."
              aria-label="Your message"
              rows={1}
              maxLength={4000}
              disabled={isConnecting || isSending}
            />

            <button
              type="submit"
              disabled={!input.trim() || isConnecting || isSending}
              aria-label="Send message"
            >
              ↑
            </button>
          </form>

          <p className="helix-chat__footer">
            Powered by HELIX AI · StyleJenich Fashion
          </p>
        </section>
      )}

      <button
        className="helix-chat__launcher"
        type="button"
        onClick={isOpen ? () => setIsOpen(false) : openChat}
        aria-label={isOpen ? 'Close fashion assistant' : 'Chat with StyleJenich'}
        aria-expanded={isOpen}
      >
        {isOpen ? '×' : '✦'}
        {!isOpen && <span>Ask StyleJenich</span>}
      </button>
    </div>
  );
}

export default HelixChat;
