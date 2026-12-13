import {
  Award,
  CheckCheck,
  Heart,
  MessageCircle,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { NotificationItem, UserProfile } from '../types/social';
import { Avatar } from './Avatar';
import { Translations } from '../lib/i18n';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  users: UserProfile[];
  t: Translations;
  onMarkAllRead: () => void;
  onMarkRead: (id: string) => void;
  onOpenFriendsTab?: () => void;
}

export function NotificationsView({
  notifications,
  users,
  t,
  onMarkAllRead,
  onMarkRead,
  onOpenFriendsTab,
}: NotificationsViewProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  const getIcon = (type: NotificationItem['type']) => {
    switch (type) {
      case 'like':
        return <Heart className="w-4 h-4 text-rose-600 fill-current" />;
      case 'follow':
        return <UserPlus className="w-4 h-4 text-blue-600" />;
      case 'comment':
        return <MessageCircle className="w-4 h-4 text-emerald-600" />;
      case 'friend_request':
        return <UserPlus className="w-4 h-4 text-blue-600" />;
      case 'friend_accept':
        return <UserCheck className="w-4 h-4 text-emerald-600" />;
      case 'quiz_result':
        return <Award className="w-4 h-4 text-amber-500" />;
    }
  };

  const getLocalizedMessage = (item: NotificationItem) => {
    if (item.type === 'like') return t.notifLiked;
    if (item.type === 'follow') return t.notifFollowed;
    if (item.type === 'comment') return t.notifCommented;
    if (item.type === 'friend_request') return t.notifFriendRequest;
    if (item.type === 'friend_accept') return t.notifFriendAccept;
    return item.message;
  };

  return (
    <section
      aria-label={t.notificationsTitle}
      className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/90 rounded-3xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
    >
      <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.notificationsTitle}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {unreadCount > 0
              ? `${unreadCount} ${t.unreadUpdatesWord}`
              : t.allCaughtUp}
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="min-h-[40px] px-3.5 rounded-2xl text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <CheckCheck className="w-4 h-4" />
            <span>{t.markAllRead}</span>
          </button>
        )}
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
        {notifications.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.noNotifications}
          </div>
        ) : (
          notifications.map((item) => {
            const actorProfile =
              (item.actorId
                ? users.find((u) => u.id === item.actorId)
                : undefined) ??
              users.find(
                (u) => u.name.toLowerCase() === item.actor.toLowerCase(),
              );
            const isFriendNotif =
              item.type === 'friend_request' || item.type === 'friend_accept';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onMarkRead(item.id);
                  if (isFriendNotif) {
                    onOpenFriendsTab?.();
                  }
                }}
                className={`w-full text-left px-5 py-4 flex items-center gap-3.5 transition-colors min-h-[64px] ${
                  item.read
                    ? 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    : 'bg-emerald-50/45 dark:bg-emerald-950/20 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/35'
                }`}
              >
                <div className="relative shrink-0">
                  <Avatar
                    name={item.actor}
                    src={actorProfile?.avatarUrl}
                    size="sm"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-800 dark:text-slate-200">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {item.actor}
                    </span>{' '}
                    <span className="text-slate-600 dark:text-slate-400">
                      · {getLocalizedMessage(item)}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {item.time}
                  </p>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  {getIcon(item.type)}
                  {!item.read && (
                    <span
                      title={t.notifNew}
                      aria-label={t.notifNew}
                      className="w-2 h-2 rounded-full bg-emerald-600 shrink-0"
                    />
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
