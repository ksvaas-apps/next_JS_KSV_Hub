import { auth } from '@/auth';
import { redirect } from 'next/navigation';

export default async function HomePage() {
  const session = await auth();
  if (!session) redirect('/');

  // Redirect to dashboard as it's now the home page
  redirect('/dashboard');
}
