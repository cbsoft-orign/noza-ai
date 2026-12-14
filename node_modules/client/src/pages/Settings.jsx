import { useCallback, useEffect, useRef, useState } from 'react';
import { Store, Globe, CheckCircle2, MapPin, Phone, Copy, QrCode } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import logoImg from '../assets/nozalogo_b2dda888.png';
import { useApp } from '../context/useApp';
import { getTranslations } from '../data/translations';
import { apiUrl } from '../api';
import RwandaLocationPicker from '../components/common/RwandaLocationPicker';

function getShopLocation(shop) {
  return {
    provinceId: shop.province_id || '',
    districtId: shop.district_id || '',
    sectorId: shop.sector_id || '',
    cellId: shop.cell_id || '',
    villageId: shop.village_id || '',
    province: shop.province || '',
    district: shop.district || '',
    sector: shop.sector || '',
    cell: shop.cell || '',
    village: shop.village || '',
    customVillage: false,
    customVillageName: '',
  };
}

export default function Settings() {
  const { shop, setShop, user, lang, setLang, theme } = useApp();
  const t = getTranslations(lang);
  const dark = theme === 'dark';
  const isShopOwner = user.role !== 'worker';
  const [shopName, setShopName] = useState(shop.name);
  const [location, setLocation] = useState(() => getShopLocation(shop));
  const [success, setSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const qrCanvasRef = useRef(null);
  const shopUrl = shop.id ? `${window.location.origin}/shop/${shop.id}` : '';

  const handleSave = async (e) => {
    e.preventDefault();
    if (!isShopOwner) return;
    setSuccess(false);
    setSaveError('');
    if (!location.provinceId || !location.districtId || !location.sectorId || !location.cellId ||
      (!location.villageId && location.customVillageName.trim().length < 2)) {
      setSaveError(t.auth.selectFullLocation);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(apiUrl('/api/shop'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: shopName,
          location: {
            provinceId: location.provinceId,
            districtId: location.districtId,
            sectorId: location.sectorId,
            cellId: location.cellId,
            villageId: location.villageId,
          },
          customVillageName: location.customVillage ? location.customVillageName.trim() : undefined,
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.ok) {
        setSaveError(payload?.message || t.settings.updateFailed);
        return;
      }

      setShop(payload.shop);
      setShopName(payload.shop.name);
      setLocation(getShopLocation(payload.shop));
      setSuccess(true);
      window.setTimeout(() => setSuccess(false), 4000);
    } catch (error) {
      console.error('Shop settings save failed', error);
      setSaveError(t.settings.updateFailed);
    } finally {
      setSaving(false);
    }
  };

  const copyShopLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shopUrl);
      setShareMessage(lang === 'rw' ? 'Linki yakoporowewe.' : 'Shop link copied.');
    } catch {
      setShareMessage(lang === 'rw' ? 'Ntibyashobotse gukoporora linki.' : 'Could not copy the shop link.');
    }
  }, [shopUrl, lang]);

  useEffect(() => {
    window.addEventListener('noza:tour-copy-shop-link', copyShopLink);
    return () => window.removeEventListener('noza:tour-copy-shop-link', copyShopLink);
  }, [copyShopLink]);

  const downloadShopQr = () => {
    const canvas = qrCanvasRef.current;
    if (!canvas) return;

    try {
      canvas.toBlob((blob) => {
        if (!blob) {
          setShareMessage(lang === 'rw' ? 'QR ntiyashoboye gukurwamo.' : 'Could not create the QR download.');
          return;
        }

        const qrImageUrl = URL.createObjectURL(blob);
        const qrImage = new Image();
        qrImage.onload = () => {
          try {
            const downloadCanvas = document.createElement('canvas');
            downloadCanvas.width = 900;
            downloadCanvas.height = 900;
            const context = downloadCanvas.getContext('2d');
            if (!context) {
              URL.revokeObjectURL(qrImageUrl);
              setShareMessage(lang === 'rw' ? 'QR ntiyashoboye gukurwamo.' : 'Could not create the QR download.');
              return;
            }

            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, downloadCanvas.width, downloadCanvas.height);
            context.drawImage(qrImage, 90, 45, 720, 720);
            context.fillStyle = '#071817';
            context.font = '700 38px Arial, sans-serif';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText('Scan to shop', 450, 824);
            URL.revokeObjectURL(qrImageUrl);

            downloadCanvas.toBlob((downloadBlob) => {
              if (!downloadBlob) {
                setShareMessage(lang === 'rw' ? 'QR ntiyashoboye gukurwamo.' : 'Could not create the QR download.');
                return;
              }

              const downloadUrl = URL.createObjectURL(downloadBlob);
              const safeShopName = (shop.name || 'shop')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '') || 'shop';
              const downloadLink = document.createElement('a');
              downloadLink.href = downloadUrl;
              downloadLink.download = `${safeShopName}-shop-qr.png`;
              downloadLink.click();
              window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
              setShareMessage(lang === 'rw' ? 'QR yakuwemo neza.' : 'Shop QR downloaded as a high-resolution PNG.');
            }, 'image/png');
          } catch (error) {
            URL.revokeObjectURL(qrImageUrl);
            console.error('Shop QR export failed', error);
            setShareMessage(lang === 'rw' ? 'QR ntiyashoboye gukurwamo.' : 'Could not create the QR download.');
          }
        };
        qrImage.onerror = () => {
          URL.revokeObjectURL(qrImageUrl);
          setShareMessage(lang === 'rw' ? 'QR ntiyashoboye gukurwamo.' : 'Could not create the QR download.');
        };
        qrImage.src = qrImageUrl;
      }, 'image/png');
    } catch (error) {
      console.error('Shop QR download failed', error);
      setShareMessage(lang === 'rw' ? 'QR ntiyashoboye gukurwamo.' : 'Could not create the QR download.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8 animate-fadeIn">
      <div>
        <h2 className={`text-2xl sm:text-3xl font-extrabold ${dark ? 'text-white' : 'text-slate-900'}`}>
          {t.settings.title}
        </h2>
        <p className={`text-xs sm:text-sm mt-1 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
          {t.settings.subtitle}
        </p>
      </div>

      {success && (
        <div
          role="status"
          className="p-4 rounded-2xl bg-[#087E73]/20 border border-[#08D9C0] text-[#08D9C0] font-semibold text-xs sm:text-sm flex items-center gap-2.5 animate-fadeIn shadow-lg shadow-[#08D9C0]/10"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{t.settings.updatedSuccess}</span>
        </div>
      )}

      <section
        data-tour="settings-qr"
        className={`min-w-0 border rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-8 shadow-sm ${
          dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
        }`}
      >
        <div className={`flex items-center gap-3 pb-5 border-b ${dark ? 'border-[#202829]' : 'border-slate-100'}`}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#087E73]/20 text-[#08D9C0]">
            <QrCode className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className={`font-bold text-base sm:text-lg ${dark ? 'text-white' : 'text-slate-900'}`}>
              {lang === 'rw' ? 'QR yo guhaha' : 'Customer QR ordering'}
            </h3>
            <p className={`mt-0.5 text-xs ${dark ? 'text-[#B4BABB]' : 'text-slate-500'}`}>
              {lang === 'rw'
                ? 'QR ifite ikirango cya NOZA. Abakiriya bashobora guhaha batinjiye muri konti.'
                : 'A branded shop QR customers can scan to browse stock and request items without an account.'}
            </p>
          </div>
        </div>

        <div className="mx-auto mt-4 w-full max-w-sm min-w-0 overflow-hidden rounded-2xl border border-[#08D9C0]/25 bg-gradient-to-br from-[#071817] via-[#0b3431] to-[#087E73] shadow-lg shadow-[#087E73]/15">
          <div className="flex min-w-0 items-center justify-center gap-2.5 p-3 sm:gap-4">
            <div className="w-fit max-w-full shrink-0 rounded-xl bg-white p-2 shadow-xl shadow-black/25 ring-1 ring-black/5">
              {shopUrl && (
                <QRCodeCanvas
                  ref={qrCanvasRef}
                  value={shopUrl}
                  size={720}
                  level="H"
                  marginSize={4}
                  fgColor="#071817"
                  bgColor="#ffffff"
                  title={`${shop.name || 'Shop'} customer ordering QR code`}
                  imageSettings={{
                    src: logoImg,
                    width: 92,
                    height: 55,
                    excavate: true,
                  }}
                  style={{
                    width: 'min(34vw, 7.5rem)',
                    height: 'min(34vw, 7.5rem)',
                  }}
                />
              )}
            </div>
            <p className="max-w-[7rem] text-center text-sm font-extrabold tracking-wide text-white">
              Scan to shop
            </p>
          </div>
        </div>

        <div className="mt-5 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
          <div className={`min-w-0 rounded-xl border px-3.5 py-3 sm:col-span-2 lg:col-span-1 ${dark ? 'border-[#202829] bg-[#07090A]' : 'border-slate-200 bg-slate-50'}`}>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {lang === 'rw' ? 'Linki y’iduka' : 'Shop link'}
            </p>
            <p className={`truncate text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{shopUrl}</p>
          </div>
          <button
            type="button"
            onClick={downloadShopQr}
            disabled={!shopUrl}
            className="inline-flex min-w-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#08D9C0] px-3 py-3 text-sm font-extrabold text-black shadow-lg shadow-[#08D9C0]/15 transition hover:-translate-y-0.5 hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
          >
            <QrCode className="h-4 w-4" />
            {lang === 'rw' ? 'Kuramo QR (PNG)' : 'Download QR'}
          </button>
          <button
            type="button"
            onClick={copyShopLink}
            disabled={!shopUrl}
            className={`inline-flex min-w-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3 py-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 ${
              dark ? 'border-[#202829] text-white hover:bg-white/5' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Copy className="h-4 w-4" />
            {lang === 'rw' ? 'Koporora linki' : 'Copy link'}
          </button>
        </div>
        {shareMessage && (
          <p role="status" className={`mt-3 text-xs font-medium ${
            shareMessage.toLowerCase().includes('could not') || shareMessage.toLowerCase().includes('ntibyashobotse') || shareMessage.toLowerCase().includes('ntiyashoboye')
              ? 'text-rose-500'
              : 'text-emerald-500'
          }`}>
            {shareMessage}
          </p>
        )}
      </section>

      {/* Shop Profile Form */}
      <div
        className={`border rounded-2xl sm:rounded-3xl p-5 sm:p-8 space-y-6 shadow-sm transition-colors ${
          dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
        }`}
      >
        <div className={`flex items-center gap-3 pb-4 border-b ${dark ? 'border-[#202829]' : 'border-slate-100'}`}>
          <div className="w-9 h-9 rounded-xl bg-[#087E73]/20 text-[#08D9C0] flex items-center justify-center">
            <Store className="w-5 h-5" />
          </div>
          <h3 className={`font-bold text-base sm:text-lg ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.settings.shopProfile}
          </h3>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                {t.settings.shopNameLabel}
              </label>
              <div className="relative">
                <Store className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => {
                    setShopName(e.target.value);
                    setSuccess(false);
                    setSaveError('');
                  }}
                  disabled={!isShopOwner || saving}
                  className={`w-full rounded-xl pl-10 pr-4 py-3 text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] transition ${
                    dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                  required
                />
              </div>
            </div>

            <div>
              <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
                {t.auth.shopLocationLabel}
              </label>
              {isShopOwner ? (
                <RwandaLocationPicker
                  value={location}
                  onChange={(nextLocation) => {
                    setLocation(nextLocation);
                    setSuccess(false);
                    setSaveError('');
                  }}
                  dark={dark}
                  disabled={saving}
                  labels={{
                    province: t.auth.provinceLabel,
                    district: t.auth.districtLabel,
                    sector: t.auth.sectorLabel,
                    cell: t.auth.cellLabel,
                    village: t.auth.villageLabel,
                    selectProvince: t.auth.selectProvince,
                    selectDistrict: t.auth.selectDistrict,
                    selectSector: t.auth.selectSector,
                    selectCell: t.auth.selectCell,
                    selectVillage: t.auth.selectVillage,
                    villageNotListed: t.auth.villageNotListed,
                    customVillageName: t.auth.customVillageName,
                    loading: t.auth.locationLoading,
                    loadError: t.auth.locationLoadError,
                    customVillageUnavailable: t.auth.customVillageUnavailable,
                  }}
                />
              ) : (
                <div className="relative">
                  <MapPin className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    value={[shop.village, shop.cell, shop.sector, shop.district, shop.province].filter(Boolean).join(', ')}
                    readOnly
                    className={`w-full rounded-xl pl-10 pr-4 py-3 text-sm border ${
                      dark ? 'bg-[#07090A] border-[#202829] text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                </div>
              )}
            </div>
          </div>

          <div>
            <label className={`block text-xs font-semibold uppercase tracking-wider mb-1.5 ${dark ? 'text-[#B4BABB]' : 'text-slate-600'}`}>
              {t.settings.whatsappPhoneLabel}
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={shop.phone}
                disabled
                className={`w-full rounded-xl pl-10 pr-4 py-3 text-sm border cursor-not-allowed ${
                  dark ? 'bg-[#07090A] border-[#202829] text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-600'
                }`}
              />
            </div>
          </div>

          {saveError && (
            <p role="alert" className="text-sm font-medium text-rose-500">
              {saveError}
            </p>
          )}

          <div className="flex items-center justify-end pt-3">
            <button
              type="submit"
              disabled={!isShopOwner || saving}
              className={`w-full sm:w-auto px-6 py-3 rounded-xl font-bold text-xs sm:text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                dark ? 'bg-[#08D9C0] text-slate-950 hover:bg-[#07c8b1]' : 'bg-[#087E73] text-white hover:bg-[#076c63]'
              }`}
            >
              {saving ? t.settings.savingChanges : t.settings.saveChanges}
            </button>
          </div>
        </form>
      </div>

      {/* Language Settings */}
      <div
        className={`border rounded-2xl p-5 sm:p-8 space-y-6 transition-colors ${
          dark ? 'bg-[#101516] border-[#202829]' : 'bg-white border-slate-200'
        }`}
      >
        <div className={`flex items-center gap-3 pb-4 border-b ${dark ? 'border-[#202829]' : 'border-slate-200'}`}>
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${dark ? 'bg-[#07090A] text-[#08D9C0]' : 'bg-slate-100 text-[#087E73]'}`}>
            <Globe className="w-5 h-5" />
          </div>
          <h3 className={`font-bold text-base sm:text-lg ${dark ? 'text-white' : 'text-slate-900'}`}>
            {t.settings.languageSettings}
          </h3>
        </div>

        <div className="max-w-md space-y-2.5">
          <label className={`block text-xs font-semibold uppercase tracking-wider ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
            {t.settings.defaultLangLabel}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`py-3 px-4 rounded-xl font-bold text-xs sm:text-sm border transition-colors ${
                lang === 'en'
                  ? dark ? 'bg-[#08D9C0] text-slate-950 border-[#08D9C0]' : 'bg-[#087E73] text-white border-[#087E73]'
                  : dark
                  ? 'bg-[#07090A] text-white border-[#242D2F] hover:border-slate-500'
                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-300'
              }`}
            >
              {t.common.english}
            </button>
            <button
              type="button"
              onClick={() => setLang('rw')}
              className={`py-3 px-4 rounded-xl font-bold text-xs sm:text-sm border transition-colors ${
                lang === 'rw'
                  ? dark ? 'bg-[#08D9C0] text-slate-950 border-[#08D9C0]' : 'bg-[#087E73] text-white border-[#087E73]'
                  : dark
                  ? 'bg-[#07090A] text-white border-[#242D2F] hover:border-slate-500'
                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-300'
              }`}
            >
              {t.common.kinyarwanda}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
