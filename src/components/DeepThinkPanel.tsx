import { useState } from 'react';
import {
  ArrowUpRight,
  BrainCircuit,
  Loader2,
  Lock,
  Send,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { FriendRequestItem, UserProfile } from '../types/social';
import { Avatar } from './Avatar';
import { extractReadableError, queryDeepThink } from '../lib/thinkApi';
import { Translations } from '../lib/i18n';

interface DeepThinkPanelProps {
  users: UserProfile[];
  currentUserId: string;
  confirmedFriendIds: Set<string>;
  incomingRequests: FriendRequestItem[];
  busyUserIds?: Set<string>;
  t: Translations;
  onConfirmFriendRequest: (requesterId: string) => void;
  onRemoveFriendOrRequest: (targetUserId: string) => void;
  onOpenFriendsTab: () => void;
  onOpenPrivateChat: (userId: string) => void;
  onOpenDeepThinkChat: () => void;
}

export function DeepThinkPanel({
  users,
  currentUserId,
  confirmedFriendIds,
  incomingRequests,
  busyUserIds,
  t,
  onConfirmFriendRequest,
  onRemoveFriendOrRequest,
  onOpenFriendsTab,
  onOpenPrivateChat,
  onOpenDeepThinkChat,
}: DeepThinkPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const userById = new Map(users.map((u) => [u.id, u]));
  const confirmedFriends = users.filter(
    (u) => u.id !== currentUserId && confirmedFriendIds.has(u.id),
  );

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);

    try {
      const result = await queryDeepThink({
        mode: 'chat',
        prompt: trimmed,
      });
      setAnswer(result.answer);
    } catch (err) {
      setError(
        extractReadableError(err, 'Could not reach the reasoning engine.'),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside className="hidden xl:flex flex-col gap-5 sticky top-4">
      {/* High Thinking Quick Studio */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/90 rounded-3xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BrainCircuit className="w-5 h-5 text-emerald-600 shrink-0" />
            <h2 className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.deepThinkTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenDeepThinkChat}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5 whitespace-nowrap"
          >
            <span>{t.fullChat}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {t.deepThinkPanelDesc}
        </p>

        <form onSubmit={handleAsk} className="mt-3.5 space-y-2.5">
          <textarea
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={t.askDeepThinkPlaceholder}
            aria-label={t.deepThinkTitle}
            className="w-full rounded-2xl bg-slate-100/85 dark:bg-slate-800/85 border border-transparent focus:border-emerald-500/40 focus:bg-white dark:focus:bg-slate-900 p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 resize-none transition-all"
          />
          <button
            type="submit"
            disabled={!question.trim() || loading}
            className="w-full min-h-[42px] px-4 rounded-2xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shadow-xs shadow-emerald-600/20 disabled:opacity-40 transition-all inline-flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t.thinkingShort}</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>{t.askHighThinkingBtn}</span>
              </>
            )}
          </button>
        </form>

        {error && (
          <p className="mt-3 text-xs text-rose-600 dark:text-rose-400 leading-relaxed">
            {error}
          </p>
        )}

        {answer && (
          <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 max-h-64 overflow-y-auto">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              {t.answerHeader}
            </p>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
              {answer}
            </p>
          </div>
        )}
      </div>

      {/* Confirmed Friends & Friend Requests Rail (Zero stranger leakage) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/90 rounded-3xl p-5 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600 shrink-0" />
            <h2 className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.friendsTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenFriendsTab}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
          >
            {t.findFriendsBtn}
          </button>
        </div>

        {incomingRequests.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
              {t.friendRequestsTitle} ({incomingRequests.length})
            </p>
            {incomingRequests.slice(0, 3).map((req) => {
              const requester = userById.get(req.requesterId);
              const displayName = requester?.name || 'Member';
              const isBusy = Boolean(busyUserIds?.has(req.requesterId));
              return (
                <div
                  key={req.id}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 space-y-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      name={displayName}
                      src={requester?.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="font-display font-semibold text-xs text-slate-900 dark:text-slate-100 truncate">
                        {displayName}
                      </p>
                      {requester?.handle && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {requester.handle}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onConfirmFriendRequest(req.requesterId)}
                      className="min-h-[34px] px-2 rounded-xl bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-60 inline-flex items-center justify-center gap-1"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <UserCheck className="w-3 h-3" />
                      )}
                      <span>{t.confirmFriendBtn}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onRemoveFriendOrRequest(req.requesterId)}
                      className="min-h-[34px] px-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold hover:bg-slate-300 dark:hover:bg-slate-600 disabled:opacity-60 inline-flex items-center justify-center gap-1"
                    >
                      <X className="w-3 h-3" />
                      <span>{t.deleteRequestBtn}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {confirmedFriends.length === 0 ? (
            <div className="py-3 text-center space-y-2">
              <Lock className="w-4 h-4 text-emerald-600 mx-auto" />
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.noFriendsYetDesc}
              </p>
              <button
                type="button"
                onClick={onOpenFriendsTab}
                className="min-h-[36px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
              >
                {t.findFriendsBtn}
              </button>
            </div>
          ) : (
            confirmedFriends.slice(0, 6).map((person) => (
              <button
                key={person.id}
                type="button"
                onClick={() => onOpenPrivateChat(person.id)}
                className="w-full py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 text-left hover:opacity-85 transition-opacity"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar
                    name={person.name}
                    src={person.avatarUrl}
                    size="sm"
                    online={person.isOnline}
                  />
                  <div className="min-w-0">
                    <p className="font-display font-semibold text-xs text-slate-900 dark:text-slate-100 truncate">
                      {person.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {person.handle}
                    </p>
                  </div>
                </div>
                <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              </button>
            ))
          )}
        </div>
      </div>
    </aside>
  );
}
