import React from 'react';

// Neutral screen shown while the saved session is being restored.
// Official Somity theme (THEME.md): somity-bg background, somity-primary spinner.
// Shown INSTEAD of the login/public page so a logged-in member who
// refreshes never sees a "logged out" flash.
const AuthLoadingScreen: React.FC = () => (
  <div
    className="min-h-screen flex flex-col items-center justify-center gap-4 bg-somity-bg"
    role="status"
    aria-live="polite"
  >
    <div className="animate-spin rounded-full h-12 w-12 border-4 border-somity-primary/20 border-t-somity-primary" />
    <p className="text-somity-primary-dark font-medium">লোড হচ্ছে…</p>
  </div>
);

export default AuthLoadingScreen;
