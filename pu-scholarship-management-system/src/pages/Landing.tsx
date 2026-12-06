import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NeuralBackground from '../components/NeuralBackground';

export default function Landing() {
  const navigate = useNavigate();
  const [fade, setFade] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setFade(true), 1800);
    const t2 = setTimeout(() => navigate('/login', { replace: true }), 2400);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [navigate]);

  return (
    <div className={`min-h-screen flex items-center justify-center bg-[#002855] relative overflow-hidden transition-opacity duration-500 ${fade ? 'opacity-0' : 'opacity-100'}`}>
      <div className="absolute inset-0 bg-gradient-to-br from-[#002855] via-[#0f2748] to-[#001a38]" />
      <NeuralBackground />
      <div className="absolute inset-0 opacity-[0.05] pointer-events-none" style={{ backgroundImage: 'url(/pentecost-logo.jpg)', backgroundRepeat: 'repeat', backgroundSize: '140px auto', backgroundPosition: 'center' }} />
      <div className="relative z-10 text-center px-6">
        <img src="/pentecost-logo.jpg" alt="Pentecost University" className="w-40 h-40 sm:w-52 sm:h-52 rounded-full object-contain bg-white p-2 mx-auto shadow-2xl ring-8 ring-white/10" />
        <p className="mt-8 text-[#E0A000] font-semibold tracking-[0.25em] uppercase text-sm sm:text-base">Pentecost University</p>
        <h1 className="mt-3 text-3xl sm:text-5xl font-bold text-white">Scholarship Management System</h1>
        <p className="mt-4 text-blue-100/70 text-sm sm:text-base">Loading...</p>
        <div className="mt-6 w-40 h-1.5 bg-white/15 rounded-full mx-auto overflow-hidden">
          <div className="h-full bg-[#E0A000] rounded-full animate-[landingbar_2s_ease-in-out_forwards]" style={{ width: '100%' }} />
        </div>
      </div>
      <style>{`@keyframes landingbar{from{transform:translateX(-100%)}to{transform:translateX(0)}}`}</style>
    </div>
  );
}
