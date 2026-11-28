export interface AuthShellProps {
  /** Painterly scene shown crisp in the left panel and blurred behind the card. */
  sceneSrc: string;
  /** Small floating character on top of the scene. */
  mascotSrc: string;
  /** Short text inside the glass chip over the scene. */
  caption: string;
  /** Small sans line above the headline, e.g. "Log in to". */
  eyebrow: string;
  /** Serif headline; may contain an <em> for the italic accent word. */
  title: React.ReactNode;
  subtitle?: string;
  children: React.ReactNode;
}
