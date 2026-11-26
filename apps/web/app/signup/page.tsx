import { AuthShell } from '@/shared/components/auth-shell';
import { SignupForm } from '@/shared/components/signup-form';

const SignupPage = () => (
  <AuthShell
    caption="Every app starts as a tiny seed"
    eyebrow="Create your account on Unlovable"
    mascotSrc="/illustrations/mascot-sun.svg"
    sceneSrc="/illustrations/auth-sunset.svg"
    title={
      <>
        Plant an idea, <em className="italic">watch it bloom</em>
      </>
    }
  >
    <SignupForm />
  </AuthShell>
);

export default SignupPage;
