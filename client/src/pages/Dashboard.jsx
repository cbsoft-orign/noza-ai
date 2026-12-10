import WelcomeHeader from '../components/dashboard/WelcomeHeader';
import StatisticsSection from '../components/dashboard/StatisticsSection';
import SalesLineChart from '../components/charts/SalesLineChart';
import StockDonutChart from '../components/charts/StockDonutChart';
import RecentActivities from '../components/dashboard/RecentActivities';
import QuickActions from '../components/dashboard/QuickActions';
import SubscriptionStatus from '../components/dashboard/SubscriptionStatus';
import { useApp } from '../context/useApp';
import { useNavigate } from 'react-router-dom';
export default function Dashboard() {
  const { user, products, theme, lang, shop } = useApp();
  const navigate = useNavigate();
  const dark = theme === 'dark';

  if (user.role === 'worker') {
    return (
      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8 animate-fadeIn">
        <WelcomeHeader />
        <div className={`rounded-2xl border p-5 sm:p-6 ${dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'}`}>
          <p className={`text-sm font-medium ${dark ? 'text-[#B4BABB]' : 'text-slate-500'}`}>
            {lang === 'rw' ? 'Ibicuruzwa biri mu bubiko' : 'Products in inventory'}
          </p>
          <p className={`mt-2 text-3xl font-black ${dark ? 'text-white' : 'text-slate-900'}`}>{products.length}</p>
          <button type="button" onClick={() => navigate('/products')} className="mt-4 text-sm font-bold text-[#087E73] hover:underline">
            {lang === 'rw' ? 'Reba ibicuruzwa' : 'View inventory'}
          </button>
        </div>
        <QuickActions />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-8 animate-fadeIn">
      <WelcomeHeader />
      {user.role === 'owner' && (
        <SubscriptionStatus shop={shop} theme={theme} lang={lang} />
      )}
      <StatisticsSection />

      {/* Chart Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <SalesLineChart />
        </div>
        <div>
          <StockDonutChart />
        </div>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-12">
        <RecentActivities />
        <QuickActions />
      </div>
    </div>
  );
}
