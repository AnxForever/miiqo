import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { AtSign, Check, ChevronDown, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { avatarColor } from "@/utils/profile/profile-rules";

/** 成员列表和历史记录沿用共享弹窗按账号分配的颜色。 */
export function AuthorBadge({ id, name }: { id: string; name: string }) {
  return (
    <span
      aria-hidden
      className="ring-chrome-border grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold uppercase ring-1"
      style={{ backgroundColor: `color-mix(in srgb, ${avatarColor(id)} 20%, transparent)` }}
    >
      {Array.from(name.trim())[0]}
    </span>
  );
}

export const MENTION_LIMIT = 10;
export type Member = { id: string; username: string };

/** 小组直接选择，人数多时收起名单。已选成员始终可以取消，即使已失去协作权限。 */
export function CommentRecipients({
  members,
  selected,
  disabled,
  onChange,
}: {
  members: Member[];
  selected: Member[];
  disabled: boolean;
  onChange: (next: Member[]) => void;
}) {
  const { t } = useTranslation("collab");
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const id = useId();
  if (!members.length && !selected.length) return null;
  const large = members.length > 4;
  const isSelected = (member: Member) => selected.some((person) => person.id === member.id);
  const remove = (member: Member) => onChange(selected.filter((person) => person.id !== member.id));
  const visible = members.filter(
    (member) => !large || member.username.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const atLimit = selected.length >= MENTION_LIMIT;
  return (
    <div className="grid min-w-0 gap-1.5" role="group" aria-label={t("comments.mentionable")}>
      {large && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={disabled}
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => {
            setExpanded(!expanded);
            setQuery("");
          }}
          className="justify-self-start rounded-full px-2 text-xs"
        >
          <AtSign />
          {t("comments.choose")}
          {!!selected.length && (
            <span className="text-muted-foreground tabular-nums">
              {selected.length}/{MENTION_LIMIT}
            </span>
          )}
          <ChevronDown
            className={cn(
              "transition-transform motion-reduce:transition-none",
              expanded && "rotate-180",
            )}
          />
        </Button>
      )}
      {(!large || expanded) && (
        <div id={id} className="grid min-w-0 gap-1.5">
          {large && (
            <div className="relative">
              <Search
                aria-hidden
                className="text-muted-foreground absolute top-1/2 left-3 size-3.5 -translate-y-1/2"
              />
              <Input
                type="search"
                disabled={disabled}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === "Enter") event.preventDefault();
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    if (query) setQuery("");
                    else setExpanded(false);
                  }
                }}
                placeholder={t("comments.recipientSearch")}
                aria-label={t("comments.recipientSearch")}
                className="h-9 rounded-xl pl-9 max-sm:text-base"
              />
            </div>
          )}
          <div className="flex max-h-25 min-w-0 flex-wrap gap-1.5 overflow-y-auto overscroll-contain p-1 [scrollbar-width:thin]">
            {visible.map((member) => {
              const active = isSelected(member);
              return (
                <Button
                  key={member.id}
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={disabled || (atLimit && !active)}
                  title={t("comments.mention", { username: member.username })}
                  aria-label={t("comments.mention", { username: member.username })}
                  aria-pressed={active}
                  onClick={() => (active ? remove(member) : onChange([...selected, member]))}
                  className={cn(
                    "max-w-full rounded-full px-2",
                    active
                      ? "bg-orange-400/15 ring-1 ring-orange-500/55"
                      : "bg-chrome-hover text-muted-foreground",
                  )}
                >
                  {active && <Check className="size-3" />}
                  <span className="truncate">@{member.username}</span>
                </Button>
              );
            })}
            {!visible.length && (
              <span role="status" className="text-muted-foreground p-1 text-xs">
                {t("comments.noMatch")}
              </span>
            )}
          </div>
        </div>
      )}
      {selected.length > 0 && (
        <div className="flex max-h-22 min-w-0 flex-wrap gap-1 overflow-y-auto [scrollbar-width:thin]">
          {selected.map((member) => {
            const left = !members.some((person) => person.id === member.id);
            if (!left && !large) return null;
            return (
              <Button
                key={member.id}
                type="button"
                size="xs"
                variant={left ? "destructive" : "secondary"}
                className="max-w-full rounded-full"
                disabled={disabled}
                aria-label={t("comments.remove", { username: member.username })}
                onClick={() => remove(member)}
              >
                <span className="truncate">@{member.username}</span>
                <X />
              </Button>
            );
          })}
        </div>
      )}
      {atLimit && (
        <span role="status" className="text-muted-foreground text-xs">
          {t("comments.limit")}
        </span>
      )}
    </div>
  );
}
