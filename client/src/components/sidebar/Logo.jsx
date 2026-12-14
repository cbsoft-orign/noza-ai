import logoImg from '../../assets/nozalogo_b2dda888.png';
import { useApp } from '../../context/useApp';

export default function Logo() {
  const { theme } = useApp();

  return (
    <div className={`p-4 flex flex-col items-center text-center border-b ${theme === 'dark' ? 'border-[#202829] bg-[#0B0F10]' : 'border-slate-200 bg-white'} relative z-10`}>
      <div className="w-full flex items-center justify-center">
        <img src={logoImg} alt="NOZA Logo" className="w-full max-h-[46px] object-contain" />
      </div>
    </div>
  );
}
