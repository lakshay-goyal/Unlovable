import { cn } from '@repo/ui-web/lib/utils';
import Link from 'next/link';

export const authColors = {
  background: '#FFF9F6',
  primary: '#FF5C1A',
  text: '#15130F',
  textMuted: '#6B625C',
  textSubtle: '#8A7C73',
  border: '#EAD7CA',
  inputBg: '#F5F0EC',
  peach: '#FFF0E8',
  peachSection: '#FFF5EF',
} as const;

export function AuthDecorBackground() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -right-16 -top-10 size-56 rounded-full bg-[#FFE8DC] opacity-70" />
      <div className="absolute -left-20 top-[38%] size-72 rounded-full bg-[#FFE5D8] opacity-50" />
      <div className="absolute -bottom-24 right-[-40px] size-80 rounded-full bg-[#FFD9C8] opacity-40" />
    </div>
  );
}

export function AuthBrandMark({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex size-[88px] items-center justify-center rounded-[28px] bg-white shadow-sm',
        className
      )}
    >
      <svg aria-hidden className="size-12" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 2C10.5 6.5 7 9 4 10c3 1 5.5 3.5 6.5 7 1-3.5 3.5-6 6.5-7-3-1-6.5-3.5-8-8Z"
          fill="#FF5C1A"
        />
      </svg>
    </div>
  );
}

type FeatureCardProps = {
  description: string;
  icon: 'sparkles' | 'bolt' | 'users';
  title: string;
};

function FeatureIcon({ icon }: { icon: FeatureCardProps['icon'] }) {
  if (icon === 'sparkles') {
    return (
      <svg aria-hidden className="size-5" viewBox="0 0 24 24" fill="none">
        <path
          d="m12 3 1.4 4.2L17.6 8.6 13.4 9.8 12 14l-1.4-4.2L6.4 8.6l4.2-1.4L12 3Zm7 9 1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3ZM5 14l.8 2.4L8.2 17l-2.4.8L5 20l-.8-2.2L2 17l2.2-.6L5 14Z"
          fill="#FF5C1A"
        />
      </svg>
    );
  }

  if (icon === 'bolt') {
    return (
      <svg aria-hidden className="size-5" viewBox="0 0 24 24" fill="none">
        <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" fill="#FF5C1A" />
      </svg>
    );
  }

  return (
    <svg aria-hidden className="size-5" viewBox="0 0 24 24" fill="none">
      <path
        d="M16 11c1.7 0 3-1.3 3-3s-1.3-3-3-3-3 1.3-3 3 1.3 3 3 3ZM8 11c1.7 0 3-1.3 3-3S9.7 5 8 5 5 6.3 5 8s1.3 3 3 3Zm0 2c-2.7 0-8 1.3-8 4v2h12v-2c0-1.1-.5-2-2.2-2.7C9.2 13.3 8.6 13 8 13Zm8 0c-.6 0-1.2.3-1.8.3-1.7.7-2.2 1.6-2.2 2.7v2h8v-2c0-2.7-5.3-4-8-4Z"
        fill="#FF5C1A"
      />
    </svg>
  );
}

export function AuthFeatureCard({ description, icon, title }: FeatureCardProps) {
  return (
    <div className="flex items-center gap-4 rounded-[22px] bg-white px-4 py-4 shadow-sm">
      <div className="flex size-12 items-center justify-center rounded-2xl bg-[#FFF0E8]">
        <FeatureIcon icon={icon} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[17px] font-bold text-[#15130F]">{title}</p>
        <p className="text-[15px] leading-5 text-[#6B625C]">{description}</p>
      </div>
    </div>
  );
}

export function AuthDivider({ label = 'or continue with' }: { label?: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-px flex-1 bg-[#EAD7CA]" />
      <span className="text-[14px] font-medium text-[#8A7C73]">{label}</span>
      <div className="h-px flex-1 bg-[#EAD7CA]" />
    </div>
  );
}

export function AuthLegalFooter() {
  return (
    <p className="text-center text-[13px] leading-5 text-[#8A7C73]">
      By continuing, you agree to our{' '}
      <Link className="font-semibold text-[#FF5C1A] hover:underline" href="#">
        Terms of Service
      </Link>{' '}
      and{' '}
      <Link className="font-semibold text-[#FF5C1A] hover:underline" href="#">
        Privacy Policy
      </Link>
      .
    </p>
  );
}

function TrustBadgeIcon({ icon }: { icon: 'lock' | 'timer' | 'shield' }) {
  if (icon === 'lock') {
    return (
      <svg aria-hidden className="size-[18px]" viewBox="0 0 24 24" fill="none">
        <rect height="10" rx="2" stroke="#FF5C1A" strokeWidth="1.8" width="14" x="5" y="11" />
        <path d="M8 11V8a4 4 0 1 1 8 0v3" stroke="#FF5C1A" strokeWidth="1.8" />
      </svg>
    );
  }

  if (icon === 'timer') {
    return (
      <svg aria-hidden className="size-[18px]" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="13" r="8" stroke="#FF5C1A" strokeWidth="1.8" />
        <path d="M12 9v5l3 2M10 3h4" stroke="#FF5C1A" strokeWidth="1.8" />
      </svg>
    );
  }

  return (
    <svg aria-hidden className="size-[18px]" viewBox="0 0 24 24" fill="none">
      <path
        d="M12 3 4 7v6c0 5 3.5 7.7 8 9 4.5-1.3 8-4 8-9V7l-8-4Z"
        stroke="#FF5C1A"
        strokeWidth="1.8"
      />
    </svg>
  );
}

export function GitHubIcon() {
  return (
    <svg aria-hidden className="size-5" viewBox="0 0 24 24">
      <path
        fill="currentColor"
        d="M12 .5C5.65.5.5 5.65.5 12c0 5.09 3.29 9.4 7.86 10.93.58.1.79-.25.79-.56v-2.03c-3.2.7-3.88-1.36-3.88-1.36-.53-1.34-1.29-1.69-1.29-1.69-1.05-.72.08-.71.08-.71 1.16.08 1.78 1.19 1.78 1.19 1.04 1.77 2.72 1.26 3.38.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18A10.9 10.9 0 0 1 12 6.17c.98 0 1.94.13 2.85.39 2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.13v3.16c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"
      />
    </svg>
  );
}

export function GoogleIcon() {
  return (
    <svg aria-hidden className="size-5" viewBox="0 0 24 24">
      <path
        d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"
        fill="currentColor"
      />
    </svg>
  );
}

export function MailIcon() {
  return (
    <svg aria-hidden className="size-[18px] text-[#8A7C73]" viewBox="0 0 24 24" fill="none">
      <path
        d="M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path d="m4 8 8 5 8-5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function LockIcon() {
  return (
    <svg aria-hidden className="size-[18px] text-[#8A7C73]" viewBox="0 0 24 24" fill="none">
      <rect height="10" rx="2" stroke="currentColor" strokeWidth="1.8" width="14" x="5" y="11" />
      <path d="M8 11V8a4 4 0 1 1 8 0v3" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function PersonIcon() {
  return (
    <svg aria-hidden className="size-[18px] text-[#8A7C73]" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}
