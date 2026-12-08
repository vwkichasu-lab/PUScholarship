import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User as UserIcon, Lock, AlertCircle, ArrowLeft, KeyRound, Eye, EyeOff, Clock } from 'lucide-react';
import { useAuth } from '../lib/auth';
import NeuralBackground from '../components/NeuralBackground';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [resetStep, setResetStep] = useState<'send' | 'verify'>('send');
  const [resetUsername, setResetUsername] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [resetMsg, setResetMsg] = useState('');
  const [lockUntil, setLockUntil] = useState(0);
  const [, setLockTick] = useState(0);
  const { login, resetPassword, forgotPassword, sessionNotice, dismissSessionNotice } = useAuth();
  const navigate = useNavigate();

  const lockedFor = lockUntil > Date.now() ? Math.ceil((lockUntil - Date.now()) / 1000) : 0;

  // Tick once a second while a lockout is counting down
  useEffect(() => {
    if (!lockUntil) return;
    const id = window.setInterval(() => {
      if (Date.now() >= lockUntil) setLockUntil(0);
      else setLockTick((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [lockUntil]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    dismissSessionNotice();
    if (lockedFor > 0) return;
    setLoading(true);
    try {
      await login(username, password);
      navigate('/', { replace: true });
    } catch (err: any) {
      let msg = err.message || 'Unable to sign in.';
      const left = err.data?.attemptsLeft;
      if (left && err.status === 401) msg += ` ${left} attempt${left === 1 ? '' : 's'} remaining before a 15-minute lock.`;
      setError(msg);
      if (err.status === 429 && err.data?.retryAfter) setLockUntil(Date.now() + Number(err.data.retryAfter) * 1000);
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setResetMsg('');
    setLoading(true);
    try {
      const msg = await forgotPassword(resetUsername);
      setResetMsg(msg);
      setResetStep('verify');
    } catch (err: any) { setError(err.message || 'Could not send the reset code.'); }
    finally { setLoading(false); }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setResetMsg('');
    if (newPassword !== confirmPassword) { setError('Passwords do not match.'); return; }
    setLoading(true);
    try {
      await resetPassword(resetUsername, resetCode, newPassword);
      setResetMsg('Password reset successful. You can now sign in.');
      setUsername(resetUsername);
      setPassword('');
      setTimeout(() => { setMode('login'); setError(''); setResetStep('send'); setResetCode(''); }, 900);
    } catch (err: any) { setError(err.message || 'Reset failed.'); }
    finally { setLoading(false); }
  };

  const watermarks = [
    { top: '6%', left: '5%', size: 110, opacity: 0.06 },
    { top: '10%', right: '8%', size: 140, opacity: 0.05 },
    { top: '38%', left: '2%', size: 90, opacity: 0.05 },
    { top: '62%', right: '4%', size: 120, opacity: 0.06 },
    { bottom: '8%', left: '10%', size: 150, opacity: 0.05 },
    { bottom: '10%', right: '12%', size: 100, opacity: 0.06 },
    { top: '22%', left: '28%', size: 70, opacity: 0.04 },
    { top: '70%', left: '42%', size: 80, opacity: 0.04 },
    { top: '18%', right: '32%', size: 75, opacity: 0.04 },
  ];

  const eyeBtn = (visible: boolean, toggle: () => void, label: string) => (
    <button type="button" onClick={toggle} aria-label={label} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1">
      {visible ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0F172A] relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-[#002855] via-[#0f172a] to-[#001a38]" />
      <NeuralBackground />
      <div className="absolute inset-0 pointer-events-none">
        {watermarks.map((w, i) => (
          <img key={i} src="/pentecost-logo.jpg" alt="" className="absolute rounded-full object-contain" style={{ top: w.top, left: w.left, right: w.right, bottom: w.bottom, width: w.size, height: w.size, opacity: w.opacity, filter: 'grayscale(100%) brightness(1.4)' }} />
        ))}
      </div>
      <div className="absolute inset-0 opacity-[0.04] pointer-events-none" style={{ backgroundImage: 'url(/pentecost-logo.jpg)', backgroundRepeat: 'repeat', backgroundSize: '140px auto', backgroundPosition: 'center' }} />

      <div className="w-full max-w-5xl relative z-10 px-4 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
        <div className="text-center lg:text-left">
          <img src="/pentecost-logo.jpg" alt="Pentecost University" className="w-24 h-24 rounded-full object-contain bg-white p-1 mx-auto lg:mx-0 mb-5 shadow-2xl ring-4 ring-white/10" />
          <p className="text-[#E0A000] font-semibold tracking-wide uppercase text-sm">Pentecost University</p>
          <h1 className="text-4xl sm:text-5xl font-bold text-white mt-2 leading-tight">Scholarship Management System</h1>
          <p className="text-blue-100/75 mt-4 max-w-xl mx-auto lg:mx-0 text-base">Manage beneficiaries, awards, letters, communication, and reports in one secure PUSMS workspace.</p>
          <div className="mt-8 hidden sm:flex flex-wrap gap-3 justify-center lg:justify-start">
            {['Beneficiary Records', 'Award Tracking', 'Letters & Reports', 'Email & SMS'].map(t => (
              <span key={t} className="px-3 py-1.5 rounded-full bg-white/10 border border-white/10 text-blue-100 text-xs backdrop-blur">{t}</span>
            ))}
          </div>
        </div>

        <div className="w-full max-w-md mx-auto lg:ml-auto">
          <form onSubmit={mode === 'login' ? handleSubmit : (resetStep === 'send' ? handleForgot : handleReset)} className="bg-white/95 backdrop-blur rounded-2xl shadow-2xl p-8 border border-white/20">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold text-slate-800">{mode === 'login' ? 'Sign in to your account' : resetStep === 'send' ? 'Forgot password' : 'Enter reset code'}</h2>
              {mode === 'forgot' && <button type="button" onClick={() => { setMode('login'); setError(''); setResetMsg(''); setResetStep('send'); }} className="text-sm text-[#004080] hover:underline inline-flex items-center gap-1"><ArrowLeft size={14}/> Back</button>}
            </div>

            {sessionNotice === 'idle' && mode === 'login' && (
              <div className="flex items-center gap-2 bg-sky-50 text-sky-700 p-3 rounded-lg mb-4 text-sm border border-sky-100">
                <Clock size={16} /> You were signed out after 15 minutes of inactivity. Please sign in again.
              </div>
            )}
            {error && (
              <div className={`flex items-start gap-2 p-3 rounded-lg mb-4 text-sm ${lockedFor > 0 ? 'bg-amber-50 text-amber-700 border border-amber-100' : 'bg-red-50 text-red-600'}`}>
                {lockedFor > 0 ? <Lock size={16} className="mt-0.5 shrink-0" /> : <AlertCircle size={16} className="mt-0.5 shrink-0" />}
                <span>
                  {error}
                  {lockedFor > 0 && <strong className="block mt-1 font-semibold">Locked — you can try again in {mmss(lockedFor)}.</strong>}
                </span>
              </div>
            )}
            {resetMsg && <div className="flex items-center gap-2 bg-emerald-50 text-emerald-700 p-3 rounded-lg mb-4 text-sm"><KeyRound size={16} /> {resetMsg}</div>}

            {mode === 'login' ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Username</label>
                  <div className="relative">
                    <UserIcon size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#004080] focus:border-[#004080] outline-none transition" placeholder="Enter your username" autoComplete="username" required />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
                  <div className="relative">
                    <Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full pl-10 pr-11 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#004080] focus:border-[#004080] outline-none transition" placeholder="Enter your password" autoComplete="current-password" required />
                    {eyeBtn(showPassword, () => setShowPassword(v => !v), showPassword ? 'Hide password' : 'Show password')}
                  </div>
                </div>
                <div className="flex justify-end"><button type="button" onClick={() => { setMode('forgot'); setError(''); setResetMsg(''); setResetUsername(username); }} className="text-sm text-[#004080] hover:underline">Forgot password?</button></div>
                <button type="submit" disabled={loading || lockedFor > 0} className="w-full bg-[#004080] text-white py-2.5 rounded-lg font-medium hover:bg-[#003366] transition-colors disabled:opacity-50">{lockedFor > 0 ? `Locked (${mmss(lockedFor)})` : loading ? 'Signing in...' : 'Sign In'}</button>
              </div>
            ) : resetStep === 'send' ? (
              <div className="space-y-4">
                <p className="text-sm text-slate-500">Enter your username and we'll email a one-time reset code to the account email.</p>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Username</label>
                  <div className="relative"><UserIcon size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type="text" value={resetUsername} onChange={(e) => setResetUsername(e.target.value)} className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#004080] focus:border-[#004080] outline-none transition" placeholder="Enter your username" autoComplete="username" required /></div>
                </div>
                <button type="submit" disabled={loading} className="w-full bg-[#004080] text-white py-2.5 rounded-lg font-medium hover:bg-[#003366] transition-colors disabled:opacity-50">{loading ? 'Sending code...' : 'Send Reset Code'}</button>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-slate-500">Enter the 6-digit code sent to the account email.</p>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Reset Code</label>
                  <div className="relative"><KeyRound size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type="text" inputMode="numeric" value={resetCode} onChange={(e) => setResetCode(e.target.value)} className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#004080] focus:border-[#004080] outline-none transition tracking-widest" placeholder="123456" required /></div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">New Password</label>
                  <div className="relative"><Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type={showNew ? 'text' : 'password'} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full pl-10 pr-11 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#004080] focus:border-[#004080] outline-none transition" placeholder="At least 6 characters" required />{eyeBtn(showNew, () => setShowNew(v => !v), showNew ? 'Hide password' : 'Show password')}</div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Confirm New Password</label>
                  <div className="relative"><Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type={showConfirm ? 'text' : 'password'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="w-full pl-10 pr-11 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#004080] focus:border-[#004080] outline-none transition" required />{eyeBtn(showConfirm, () => setShowConfirm(v => !v), showConfirm ? 'Hide password' : 'Show password')}</div>
                </div>
                <button type="submit" disabled={loading} className="w-full bg-[#004080] text-white py-2.5 rounded-lg font-medium hover:bg-[#003366] transition-colors disabled:opacity-50">{loading ? 'Resetting...' : 'Reset Password'}</button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
