// Supabase project settings. The publishable key is meant to be public:
// it only allows what the database's row level security policies allow.
// Never put the secret (service_role) key in this file.
export const config = {
  supabaseUrl: 'https://imhnhhbbmcwhytmblqcp.supabase.co',
  supabaseKey: 'sb_publishable_apZETVg1c5XHig_x7V1UnQ_SY9ygqjZ',
  // "Continue with Google / Apple" buttons on the sign-in page. Each provider must
  // first be switched on in Supabase (Authentication > Sign In / Providers); see README.
  google: true,
  apple: false,
  // Google Workspace domain: the Google account picker shows only accounts from it.
  // A hint, not a lock: the Founder's approval still decides who gets in. '' = any account.
  googleDomain: 'shaffedits.com',
}
