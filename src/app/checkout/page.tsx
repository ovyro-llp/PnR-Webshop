import { redirect } from 'next/navigation';

export default function CheckoutRedirectPage() {
  redirect('/?checkout=1');
}
