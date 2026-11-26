import { AuthShell } from '@/shared/components/auth-shell';
import { LoginForm } from '@/shared/components/login-form';

const LoginPage = () => (
  <AuthShell
    caption="Your garden of ideas is waiting"
    eyebrow="Log in to"
    mascotSrc="/illustrations/mascot-blob.svg"
    sceneSrc="/illustrations/auth-garden.svg"
    subtitle="Pick up where you left off — your plans, code and previews are right here."
    title={
      <>
        Where ideas <em className="italic">grow</em> into apps
      </>
    }
  >
    <LoginForm />
  </AuthShell>
);

export default LoginPage;
