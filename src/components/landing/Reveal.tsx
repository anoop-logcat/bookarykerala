import { useEffect, useRef, useState, type ReactNode } from "react";
import { SafeImage } from "@/components/SafeImage";

type RevealProps = {
  children: ReactNode;
  className?: string;
  delay?: number;
  as?: "div" | "section" | "figure" | "li";
};

/** Fades + slides content in once it scrolls into view. */
export function Reveal({ children, className = "", delay = 0, as = "div" }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const Tag = as as "div";
  return (
    <Tag
      ref={ref as React.RefObject<HTMLDivElement>}
      className={`landing-reveal ${visible ? "is-visible" : ""} ${className}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </Tag>
  );
}

type PhoneMockProps = {
  src: string;
  alt: string;
  className?: string;
};

/** Phone frame wrapper used to showcase real Bookary screens. */
export function PhoneMock({ src, alt, className = "" }: PhoneMockProps) {
  return (
    <div className={`landing-phone ${className}`}>
      <span className="landing-phone-notch" aria-hidden />
      <SafeImage src={src} alt={alt} loading="lazy" decoding="async" />
    </div>
  );
}
