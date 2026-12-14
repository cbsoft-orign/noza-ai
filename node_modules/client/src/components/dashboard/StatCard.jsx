import { Package, ShoppingCart, Users, TrendingUp, DollarSign, Smartphone } from 'lucide-react';
import { useApp } from '../../context/useApp';

const iconMap = {
  Package,
  ShoppingCart,
  Users,
  DollarSign,
  Smartphone,
  TrendingUp,
};

export default function StatCard({ title, value, growth, icon, subtitle }) {
  const { theme } = useApp();
  const dark = theme === 'dark';
  const IconC = iconMap[icon] || Package;

  return (
    <div
      className={`border rounded-2xl p-4 sm:p-5 flex flex-col justify-between transition-colors ${
        dark
          ? 'bg-[#101516] border-[#202829] hover:border-[#2E393B]'
          : 'bg-white border-slate-200 hover:border-slate-300'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className={`text-xs sm:text-sm font-semibold ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
          {title}
        </span>
        <div
          className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
            dark
              ? 'bg-[#07090A] border-[#242D2F] text-[#08D9C0]'
              : 'bg-slate-50 border-slate-200 text-[#087E73]'
          }`}
        >
          <IconC className="w-4 h-4" />
        </div>
      </div>
      <div className="mt-3 sm:mt-4">
        <h3 className={`text-xl sm:text-2xl font-bold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
          {value}
        </h3>
        <div className="flex items-center gap-2 mt-2 flex-wrap">
          <span
            className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md ${
              dark
                ? 'text-[#08D9C0] bg-[#08D9C0]/10'
                : 'text-[#087E73] bg-teal-50'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" /> {growth}
          </span>
          <span className={`text-[11px] ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {subtitle}
          </span>
        </div>
      </div>
    </div>
  );
}
