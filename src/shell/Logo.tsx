/** The Modulo mark (public/logo-mark.png: white on transparent, from logo.png). */
export function LogoMark({ size = 16 }: { size?: number }) {
  return <img src="/logo-mark.png" alt="" aria-hidden draggable={false} style={{ height: size * 0.78, width: "auto" }} />;
}
