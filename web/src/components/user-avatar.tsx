import { useTranslation } from "react-i18next";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { avatarColor } from "@/utils/profile/profile-rules";

const rabbitSrc = `${import.meta.env.BASE_URL ?? "/"}miiqo.png`;

/**
 * 个人页、侧栏和画布共用的头像。兔子只在展示层兜底，上传状态由真实头像地址决定。
 * @param userId 用户 ID；未知时用天空蓝
 * @param name 显示名，用于图片的替代文本
 * @param src 已上传头像的地址
 * @param size 边长（像素）
 */
export function UserAvatar({
  userId,
  name,
  src,
  size = 32,
  className,
}: {
  userId?: string | null;
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  const { t } = useTranslation();
  const alt = t("account.avatarAlt", { name: name.trim() || t("account.fallbackName") });
  const uploaded = src?.trim();

  return (
    <Avatar
      className={cn("shrink-0 overflow-hidden after:mix-blend-normal", className)}
      style={{ width: size, height: size }}
    >
      {uploaded && (
        <AvatarImage
          key={uploaded}
          keepMounted
          src={uploaded}
          alt={alt}
          className="absolute inset-0 aria-hidden:invisible"
        />
      )}
      <AvatarFallback
        className="overflow-hidden bg-white bg-linear-to-br from-current/60 via-current/20 to-sky-50 text-sky-400"
        style={{ color: userId ? avatarColor(userId) : undefined }}
      >
        <img
          src={rabbitSrc}
          alt={alt}
          draggable={false}
          className="size-full translate-y-[6%] scale-105 object-contain"
        />
      </AvatarFallback>
    </Avatar>
  );
}
