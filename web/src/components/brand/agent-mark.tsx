import wave from "@/assets/auth/wave.webp";
import { Logo } from "@/components/brand/logo";

/** 头像与启动按钮共用米可兔，图标本身不重复播报按钮名称。 */
export function AgentMark({
  size = 24,
  welcoming = false,
  className,
}: {
  size?: number;
  welcoming?: boolean;
  className?: string;
}) {
  return <Logo size={size} src={welcoming ? wave : undefined} className={className} />;
}
