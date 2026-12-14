import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import { apiUrl } from '../../api';
import {
  discreteProductUnits,
  formatUnitAmount,
  productUnits,
  suggestProductUnit,
} from '../../data/productUnits';
import { getTranslations } from '../../data/translations';

const MAX_SCAN_DIMENSION = 1600;
const JPEG_QUALITY = 0.86;

const TEMPLATE_EXAMPLES = [
  { name: 'Umuceri (Rice)', qty: '25 kg', buying: '1,200', selling: '1,500' },
  { name: 'Isukari (Sugar)', qty: '10 kg', buying: '1,100', selling: '1,350' },
  { name: 'Amavuta (Cooking Oil)', qty: '6 L', buying: '2,200', selling: '2,600' },
  { name: 'Isabune (Soap)', qty: '20 pcs', buying: '400', selling: '500' },
];

function normalizeName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function createRowId() {
  return `scan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function compressImageSourceToJpeg(sourceWidth, sourceHeight, drawFn) {
  const scale = Math.min(1, MAX_SCAN_DIMENSION / Math.max(sourceWidth, sourceHeight, 1));
  const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
  const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas context unavailable');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  drawFn(ctx, targetWidth, targetHeight);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('Could not encode photo'))),
      'image/jpeg',
      JPEG_QUALITY
    );
  });
  const previewUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  return { blob, previewUrl };
}

async function compressFileToJpeg(file) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Invalid image file'));
      element.src = objectUrl;
    });
    return await compressImageSourceToJpeg(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      (ctx, w, h) => {
        ctx.drawImage(img, 0, 0, w, h);
      }
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function downloadPrintablePaperTemplate(shopName, lang) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const isRw = lang === 'rw';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('NOZA AI - Stock & Product Paper Template', 14, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(70, 80, 90);
  const subtitle = isRw
    ? `Iduka: ${shopName || 'My Shop'} | Andika ibicuruzwa ku murongo hanyuma ufate ifoto ukoresheje AI Shelf Scanner.`
    : `Shop: ${shopName || 'My Shop'} | Write your items clearly below, then scan this sheet with AI Shelf Scanner.`;
  doc.text(subtitle, 14, 25);

  const startY = 34;
  const rowHeight = 11;
  const colWidths = [74, 34, 38, 36];
  const headers = isRw
    ? ['Product Name (Izina)', 'Qty & Unit', 'Buying (RWF)', 'Selling (RWF)']
    : ['Product Name', 'Qty & Unit', 'Buying Price (RWF)', 'Selling Price (RWF)'];

  doc.setFillColor(15, 23, 42);
  doc.rect(14, startY, 182, rowHeight, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  let x = 14;
  headers.forEach((header, idx) => {
    doc.text(header, x + 2.5, startY + 7.2);
    x += colWidths[idx];
  });

  const totalRows = 20;
  for (let row = 0; row < totalRows; row += 1) {
    const y = startY + rowHeight * (row + 1);
    if (row === 0) {
      doc.setFillColor(241, 245, 249);
      doc.rect(14, y, 182, rowHeight, 'F');
    }
    doc.setDrawColor(180, 190, 200);
    doc.setLineWidth(0.3);
    let cellX = 14;
    colWidths.forEach((width) => {
      doc.rect(cellX, y, width, rowHeight);
      cellX += width;
    });

    if (row === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(15, 118, 110);
      doc.text('Example: Umuceri', 16.5, y + 7.2);
      doc.text('25 kg', 14 + colWidths[0] + 2.5, y + 7.2);
      doc.text('1200', 14 + colWidths[0] + colWidths[1] + 2.5, y + 7.2);
      doc.text('1500', 14 + colWidths[0] + colWidths[1] + colWidths[2] + 2.5, y + 7.2);
    }
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  const footerNote = isRw
    ? 'Inama: Koresha ikaramu yijimye, wirinde igicucu ku rupapuro, kandi ushyire inkingi zose imbere ya kamera.'
    : 'Tip: Use dark pen, avoid shadows, and keep all 4 columns flat inside the camera frame.';
  doc.text(footerNote, 14, 275);

  doc.save('noza-stock-paper-template.pdf');
}

function PaperTemplateCard({ dark, lang, shopName, t }) {
  return (
    <div
      className={`rounded-xl border p-4 space-y-3 ${
        dark ? 'bg-[#0B0F10] border-[#242D2F]' : 'bg-slate-50 border-slate-200'
      }`}
    >
      <div>
        <h4 className={`text-sm font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>
          {t.products.templateTitle}
        </h4>
        <p className={`text-xs mt-1 leading-relaxed ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
          {t.products.templateSubtitle}
        </p>
      </div>

      {/* Unstructured Handwritten / Freeform Paper Examples */}
      <div
        className={`rounded-lg border p-3 space-y-1.5 ${
          dark ? 'bg-[#101516] border-[#242D2F]' : 'bg-white border-slate-200'
        }`}
      >
        <p className={`text-[11px] font-semibold ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
          {t.products.unstructuredExamplesTitle}
        </p>
        <div className={`font-mono text-[11px] space-y-1 ${dark ? 'text-slate-200' : 'text-slate-800'}`}>
          <p>• {t.products.unstructuredExample1}</p>
          <p>• {t.products.unstructuredExample2}</p>
          <p>• {t.products.unstructuredExample3}</p>
        </div>
      </div>

      <p className={`text-[11px] font-semibold ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
        {t.products.optionalTemplateLabel}
      </p>

      <div
        className={`rounded-lg border overflow-hidden ${
          dark ? 'bg-[#101516] border-[#242D2F]' : 'bg-white border-slate-200'
        }`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr
                className={`border-b font-semibold ${
                  dark
                    ? 'bg-[#161D1E] border-[#242D2F] text-slate-200'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                <th className={`py-1.5 px-2 border-r ${dark ? 'border-[#242D2F]' : 'border-slate-200'}`}>
                  {t.products.templateColName}
                </th>
                <th className={`py-1.5 px-2 border-r ${dark ? 'border-[#242D2F]' : 'border-slate-200'}`}>
                  {t.products.templateColQty}
                </th>
                <th className={`py-1.5 px-2 border-r ${dark ? 'border-[#242D2F]' : 'border-slate-200'}`}>
                  {t.products.templateColBuy}
                </th>
                <th className="py-1.5 px-2">{t.products.templateColSell}</th>
              </tr>
            </thead>
            <tbody className={`divide-y font-mono ${dark ? 'divide-[#242D2F]' : 'divide-slate-200'}`}>
              {TEMPLATE_EXAMPLES.map((row) => (
                <tr key={row.name}>
                  <td
                    className={`py-1.5 px-2 border-r font-semibold ${
                      dark ? 'border-[#242D2F] text-white' : 'border-slate-200 text-slate-900'
                    }`}
                  >
                    {row.name}
                  </td>
                  <td
                    className={`py-1.5 px-2 border-r ${
                      dark ? 'border-[#242D2F] text-slate-200' : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {row.qty}
                  </td>
                  <td
                    className={`py-1.5 px-2 border-r ${
                      dark ? 'border-[#242D2F] text-slate-200' : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {row.buying}
                  </td>
                  <td className={`py-1.5 px-2 font-semibold ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`}>
                    {row.selling}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ul className={`space-y-1 text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
        <li>• {t.products.templateTip1}</li>
        <li>• {t.products.templateTip2}</li>
        <li>• {t.products.templateTip3}</li>
      </ul>

      <button
        type="button"
        onClick={() => downloadPrintablePaperTemplate(shopName, lang)}
        className={`w-full py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition ${
          dark
            ? 'bg-[#101516] border-[#2A3537] text-slate-100 hover:border-slate-400'
            : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
        }`}
      >
        <FileDown className="w-4 h-4" />
        <span>{t.products.downloadTemplatePdf}</span>
      </button>
    </div>
  );
}

function buildRowExtraTags(row, t) {
  const parts = [];
  if (row.brand) parts.push(row.brand);
  if (row.category) parts.push(row.category);
  if (row.sku) parts.push(`SKU: ${row.sku}`);
  if (row.totalCost !== null && row.totalCost !== undefined) {
    parts.push(`${t.products.totalCostLabel}: ${Number(row.totalCost).toLocaleString()} RWF`);
  }
  if (row.notes) parts.push(row.notes);
  return parts;
}

export default function AIShelfScannerModal({
  isOpen,
  onClose,
  dark,
  lang,
  shop,
  products,
  addProduct,
  addStock,
  updateShopCredits,
  onImported,
}) {
  const navigate = useNavigate();
  const t = getTranslations(lang);
  const creditsRemaining = Number(shop?.credits ?? 0);
  const outOfCredits = creditsRemaining <= 0;
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);
  const nativeCameraInputRef = useRef(null);
  const textFileInputRef = useRef(null);

  const [step, setStep] = useState('capture'); // 'capture' | 'preview' | 'review'
  const [inputMode, setInputMode] = useState('camera'); // 'camera' | 'text'
  const [showMobileTemplate, setShowMobileTemplate] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [cameraRetryKey, setCameraRetryKey] = useState(0);
  const [cameraState, setCameraState] = useState('starting'); // 'idle' | 'starting' | 'active' | 'error'
  const [cameraError, setCameraError] = useState('');
  const [capturedBlob, setCapturedBlob] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [textInput, setTextInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [detectedStructure, setDetectedStructure] = useState('');
  const [documentSummary, setDocumentSummary] = useState('');
  const [detectedRows, setDetectedRows] = useState([]);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');

  const existingByNormalizedName = useMemo(() => {
    const map = new Map();
    for (const product of products) {
      const key = normalizeName(product.name);
      if (key && !map.has(key)) map.set(key, product);
    }
    return map;
  }, [products]);

  const stopCameraMedia = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!isOpen || step !== 'capture' || inputMode !== 'camera') {
      stopCameraMedia();
      return;
    }
    let active = true;
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices || !mediaDevices.getUserMedia) {
      Promise.resolve().then(() => {
        if (!active) return;
        setCameraState('error');
        setCameraError(t.products.cameraUnavailable);
      });
      return () => {
        active = false;
        stopCameraMedia();
      };
    }

    stopCameraMedia();
    mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      })
      .then(async (stream) => {
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraError('');
        setCameraState('active');
      })
      .catch(() => {
        if (!active) return;
        setCameraState('error');
        setCameraError(t.products.cameraUnavailable);
      });

    return () => {
      active = false;
      stopCameraMedia();
    };
  }, [isOpen, step, inputMode, facingMode, cameraRetryKey, stopCameraMedia, t.products.cameraUnavailable]);

  const resetAndClose = () => {
    stopCameraMedia();
    setCameraState('starting');
    setStep('capture');
    setInputMode('camera');
    setCapturedBlob(null);
    setPreviewUrl('');
    setTextInput('');
    setScanError('');
    setImportError('');
    setDetectedStructure('');
    setDocumentSummary('');
    setDetectedRows([]);
    setCameraError('');
    onClose();
  };

  const applyExtractedResponse = (data) => {
    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length === 0) {
      setScanError(data.unreadable_reason || t.products.noItemsDetected);
      return false;
    }

    const mappedRows = items.map((item) => {
      const cleanName = String(item.name || '').trim();
      const match = existingByNormalizedName.get(normalizeName(cleanName)) || null;
      const unit = item.unit || match?.unit || suggestProductUnit(cleanName);
      const qty = item.quantity !== null && item.quantity !== undefined ? String(item.quantity) : '1';
      const buy = item.buying_price !== null && item.buying_price !== undefined
        ? String(item.buying_price)
        : match
        ? String(match.buying_price)
        : '';
      const sell = item.selling_price !== null && item.selling_price !== undefined
        ? String(item.selling_price)
        : match
        ? String(match.selling_price)
        : '';
      const threshold = item.low_stock_threshold !== null && item.low_stock_threshold !== undefined
        ? String(item.low_stock_threshold)
        : match
        ? String(match.low_stock_threshold ?? 2)
        : '2';

      return {
        id: createRowId(),
        selected: true,
        name: cleanName,
        quantity: qty,
        unit,
        buyingPrice: buy,
        sellingPrice: sell,
        lowStockThreshold: threshold,
        totalCost: item.total_cost ?? null,
        category: item.category || '',
        brand: item.brand || '',
        sku: item.sku || '',
        notes: item.notes || '',
        confidence: typeof item.confidence === 'number' ? item.confidence : 0.85,
        rawLine: item.raw_line || '',
        matchedProduct: match,
        mode: match ? 'restock' : 'create',
      };
    });

    setDetectedStructure(data.detected_structure || '');
    setDocumentSummary(data.document_summary || '');
    setDetectedRows(mappedRows);
    setImportError('');
    setStep('review');
    return true;
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    try {
      const { blob, previewUrl: url } = await compressImageSourceToJpeg(
        video.videoWidth,
        video.videoHeight,
        (ctx, w, h) => {
          ctx.drawImage(video, 0, 0, w, h);
        }
      );
      setCapturedBlob(blob);
      setPreviewUrl(url);
      setScanError('');
      setStep('preview');
    } catch {
      setScanError(t.products.scanErrorGeneric);
    }
  };

  const handleFilePicked = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const isTextFile =
      file.type.startsWith('text/') ||
      file.type === 'application/csv' ||
      /\.(txt|csv|tsv)$/i.test(file.name);

    if (isTextFile) {
      try {
        const content = (await file.text()).trim();
        if (!content) {
          setScanError(t.products.enterTextRequired);
          return;
        }
        setInputMode('text');
        setTextInput(content);
        setScanError('');
      } catch {
        setScanError(t.products.scanErrorGeneric);
      }
      return;
    }

    try {
      const { blob, previewUrl: url } = await compressFileToJpeg(file);
      setCapturedBlob(blob);
      setPreviewUrl(url);
      setScanError('');
      setStep('preview');
    } catch {
      setScanError(t.products.scanErrorGeneric);
    }
  };

  const handleScanImage = async () => {
    if (!capturedBlob) return;
    setScanning(true);
    setScanError('');

    try {
      const formData = new FormData();
      formData.append('image', capturedBlob, 'paper-stock-scan.jpg');
      formData.append('village', shop?.village || 'Kigali');
      formData.append('lang', lang);

      const res = await fetch(apiUrl('/api/products/from-image'), {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (typeof data.credits_remaining === 'number') {
        updateShopCredits?.(data.credits_remaining);
      }

      if (!res.ok || !data.ok) {
        setScanError(data.message || t.products.scanErrorGeneric);
        return;
      }

      applyExtractedResponse(data);
    } catch {
      setScanError(t.products.scanErrorGeneric);
    } finally {
      setScanning(false);
    }
  };

  const handleScanText = async () => {
    const trimmed = textInput.trim();
    if (!trimmed) {
      setScanError(t.products.enterTextRequired);
      return;
    }
    setScanning(true);
    setScanError('');

    try {
      const res = await fetch(apiUrl('/api/products/from-image'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          textData: trimmed,
          village: shop?.village || 'Kigali',
          lang,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (typeof data.credits_remaining === 'number') {
        updateShopCredits?.(data.credits_remaining);
      }

      if (!res.ok || !data.ok) {
        setScanError(data.message || t.products.scanErrorGeneric);
        return;
      }

      applyExtractedResponse(data);
    } catch {
      setScanError(t.products.scanErrorGeneric);
    } finally {
      setScanning(false);
    }
  };

  const updateRow = (rowId, patch) => {
    setDetectedRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const updated = { ...row, ...patch };
        if (patch.name !== undefined) {
          const match = existingByNormalizedName.get(normalizeName(patch.name)) || null;
          updated.matchedProduct = match;
          if (!match && updated.mode === 'restock') {
            updated.mode = 'create';
          }
        }
        return updated;
      })
    );
  };

  const handleAddEmptyRow = () => {
    setDetectedRows((prev) => [
      ...prev,
      {
        id: createRowId(),
        selected: true,
        name: '',
        quantity: '1',
        unit: 'piece',
        buyingPrice: '',
        sellingPrice: '',
        lowStockThreshold: '2',
        totalCost: null,
        category: '',
        brand: '',
        sku: '',
        notes: '',
        confidence: 1,
        rawLine: '',
        matchedProduct: null,
        mode: 'create',
      },
    ]);
  };

  const handleRemoveRow = (rowId) => {
    setDetectedRows((prev) => prev.filter((row) => row.id !== rowId));
  };

  const selectedRows = detectedRows.filter((row) => row.selected);
  const allSelected = detectedRows.length > 0 && selectedRows.length === detectedRows.length;

  const handleToggleAll = () => {
    const nextValue = !allSelected;
    setDetectedRows((prev) => prev.map((row) => ({ ...row, selected: nextValue })));
  };

  const handleImportSelected = async () => {
    if (selectedRows.length === 0) return;
    setImportError('');

    for (const row of selectedRows) {
      const cleanName = row.name.trim();
      const qtyNum = Number(row.quantity);
      const sellNum = row.sellingPrice === '' ? NaN : Number(row.sellingPrice);
      const buyNum = row.buyingPrice === '' ? 0 : Number(row.buyingPrice);

      if (!cleanName || !Number.isFinite(qtyNum) || qtyNum <= 0) {
        setImportError(t.products.missingRequiredFields);
        return;
      }
      if (discreteProductUnits.has(row.unit) && !Number.isInteger(qtyNum)) {
        setImportError(`${cleanName}: ${row.unit} quantity must be a whole number.`);
        return;
      }
      if (row.mode === 'create' && (!Number.isFinite(sellNum) || sellNum < 0 || !Number.isFinite(buyNum) || buyNum < 0)) {
        setImportError(t.products.missingRequiredFields);
        return;
      }
    }

    const newCreateRows = selectedRows.filter((row) => row.mode === 'create' || !row.matchedProduct);
    const effectiveProductLimit =
      shop?.planCapabilities?.productLimit !== undefined
        ? shop.planCapabilities.productLimit
        : shop?.plan === 'free'
          ? 10
          : null;
    if (effectiveProductLimit !== null) {
      const remainingSlots = Math.max(0, effectiveProductLimit - products.length);
      if (newCreateRows.length > remainingSlots) {
        setImportError(t.products.freeLimitExceededSelection(remainingSlots));
        return;
      }
    }

    setImporting(true);
    let createdCount = 0;
    let restockedCount = 0;
    let firstError = '';
    const importedIds = new Set();

    try {
      for (const row of selectedRows) {
        const cleanName = row.name.trim();
        const qtyNum = Number(row.quantity);

        if (row.mode === 'restock' && row.matchedProduct) {
          const ok = await addStock(row.matchedProduct.id, qtyNum, {
            silent: true,
            onError: (msg) => {
              if (!firstError) firstError = msg;
            },
          });
          if (ok) {
            restockedCount += 1;
            importedIds.add(row.id);
          }
        } else {
          const buyNum = row.buyingPrice === '' ? 0 : Math.round(Number(row.buyingPrice));
          const sellNum = Math.round(Number(row.sellingPrice));
          const thresholdNum = row.lowStockThreshold === '' ? 2 : Math.max(0, Number(row.lowStockThreshold) || 2);
          const searchKeywords = [cleanName, row.brand, row.category, row.sku]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();

          const ok = await addProduct(
            {
              name: cleanName,
              name_kv: searchKeywords,
              buying_price: buyNum,
              selling_price: sellNum,
              quantity: qtyNum,
              unit: row.unit || suggestProductUnit(cleanName),
              low_stock_threshold: thresholdNum,
            },
            {
              silent: true,
              onError: (msg) => {
                if (!firstError) firstError = msg;
              },
            }
          );
          if (ok) {
            createdCount += 1;
            importedIds.add(row.id);
          }
        }
      }

      if (importedIds.size > 0 && importedIds.size === selectedRows.length) {
        onImported?.({ created: createdCount, restocked: restockedCount });
        resetAndClose();
        return;
      }

      if (importedIds.size > 0) {
        setDetectedRows((prev) => prev.filter((row) => !importedIds.has(row.id)));
        onImported?.({ created: createdCount, restocked: restockedCount });
      }
      if (firstError) {
        setImportError(firstError);
      }
    } finally {
      setImporting(false);
    }
  };

  if (!isOpen) return null;

  const inputClass = `w-full rounded-lg px-2.5 py-2 text-xs sm:text-sm border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] ${
    dark
      ? 'bg-[#101516] border-[#2A3537] text-white placeholder-slate-400'
      : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
  }`;

  const labelClass = `block text-[11px] font-semibold mb-1 ${dark ? 'text-slate-200' : 'text-slate-700'}`;

  return (
    <div className="fixed inset-0 bg-black/75 flex items-center justify-center z-50 p-2 sm:p-4 animate-fadeIn">
      <div
        className={`border rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-xl overflow-hidden ${
          dark ? 'bg-[#101516] border-[#242D2F] text-white' : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Header */}
        <div
          className={`px-4 sm:px-6 py-3.5 border-b flex items-start justify-between gap-3 ${
            dark ? 'border-[#242D2F] bg-[#0B0F10]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold flex items-center gap-2">
              <Sparkles className={`w-4 h-4 shrink-0 ${dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}`} />
              <span className="truncate">{t.products.scannerModalTitle}</span>
            </h3>
            <p className={`text-xs mt-0.5 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              {t.products.scannerModalSubtitle}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                outOfCredits
                  ? dark
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                  : dark
                  ? 'bg-[#101516] border-[#242D2F] text-slate-200'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              {t.voice.aiCreditsRemaining(creditsRemaining)} · {t.voice.creditPerUse}
            </span>
            <button
              type="button"
              onClick={resetAndClose}
              aria-label={t.common.close}
              className={`p-1.5 rounded-lg transition shrink-0 ${
                dark ? 'text-slate-300 hover:text-white hover:bg-white/10' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Clean Step Indicator */}
        <div
          className={`px-4 sm:px-6 border-b flex items-center gap-4 sm:gap-6 overflow-x-auto text-xs font-semibold ${
            dark ? 'border-[#242D2F] bg-[#101516]' : 'border-slate-200 bg-white'
          }`}
        >
          {[
            { id: 'capture', label: t.products.scannerStepGuide },
            ...(inputMode === 'camera' || previewUrl
              ? [{ id: 'preview', label: t.products.scannerStepPreview }]
              : []),
            { id: 'review', label: t.products.scannerStepReview },
          ].map((item) => {
            const isActive = step === item.id;
            return (
              <div
                key={item.id}
                className={`py-2.5 border-b-2 shrink-0 transition-colors ${
                  isActive
                    ? dark
                      ? 'border-[#08D9C0] text-white'
                      : 'border-[#087E73] text-slate-900'
                    : dark
                    ? 'border-transparent text-slate-400'
                    : 'border-transparent text-slate-500'
                }`}
              >
                {item.label}
              </div>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
          {outOfCredits && step !== 'review' && (
            <div
              className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm ${
                dark
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">{t.voice.noCreditsTitle}</p>
                  <p className="text-xs mt-0.5">{t.voice.noCreditsHint}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetAndClose();
                  navigate('/billing');
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold shrink-0 ${
                  dark ? 'bg-[#08D9C0] text-slate-950' : 'bg-[#087E73] text-white'
                }`}
              >
                {t.voice.goToBilling}
              </button>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.csv,.txt,.tsv"
            onChange={handleFilePicked}
            className="hidden"
          />
          <input
            ref={nativeCameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFilePicked}
            className="hidden"
          />
          <input
            ref={textFileInputRef}
            type="file"
            accept=".csv,.txt,.tsv,text/plain,text/csv"
            onChange={handleFilePicked}
            className="hidden"
          />

          {/* STEP 1: INPUT & FORMAT */}
          {step === 'capture' && (
            <div className="space-y-4">
              {/* Input Mode Switcher */}
              <div
                className={`inline-flex p-1 rounded-xl border ${
                  dark ? 'bg-[#0B0F10] border-[#242D2F]' : 'bg-slate-100 border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setScanError('');
                    setCameraState('starting');
                    setInputMode('camera');
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    inputMode === 'camera'
                      ? dark
                        ? 'bg-[#08D9C0] text-slate-950 font-bold'
                        : 'bg-white text-slate-900 shadow-xs font-bold'
                      : dark
                      ? 'text-slate-300 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{t.products.scannerModeCamera}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScanError('');
                    setInputMode('text');
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                    inputMode === 'text'
                      ? dark
                        ? 'bg-[#08D9C0] text-slate-950 font-bold'
                        : 'bg-white text-slate-900 shadow-xs font-bold'
                      : dark
                      ? 'text-slate-300 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{t.products.scannerModeText}</span>
                </button>
              </div>

              {scanError && (
                <div
                  className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs sm:text-sm ${
                    dark
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                      : 'border-amber-300 bg-amber-50 text-amber-900'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{scanError}</span>
                </div>
              )}

              {inputMode === 'camera' ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Camera Section (First on Mobile, Left on PC) */}
                  <div className="lg:col-span-7 flex flex-col gap-3">
                    <div className="relative aspect-[4/3] sm:aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-700 flex items-center justify-center">
                      <video
                        ref={videoRef}
                        playsInline
                        muted
                        autoPlay
                        className={`w-full h-full object-cover ${cameraState === 'active' ? 'opacity-100' : 'opacity-0'}`}
                      />

                      {cameraState === 'active' && (
                        <div className="absolute inset-4 pointer-events-none border border-white/40 rounded-lg" />
                      )}

                      {cameraState === 'starting' && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-200 text-xs">
                          <Loader2 className="w-7 h-7 animate-spin text-[#08D9C0]" />
                          <span>{t.products.cameraStarting}</span>
                        </div>
                      )}

                      {cameraState === 'error' && (
                        <div className="absolute inset-0 p-5 flex flex-col items-center justify-center text-center gap-3">
                          <Camera className="w-8 h-8 text-slate-300" />
                          <p className="text-xs sm:text-sm text-slate-200 max-w-sm">{cameraError}</p>
                          <button
                            type="button"
                            onClick={() => {
                              setCameraState('starting');
                              setCameraError('');
                              setCameraRetryKey((k) => k + 1);
                            }}
                            className="px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>{t.products.startCamera}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Camera Unstructured Paper Hint */}
                    <p className={`text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {t.products.cameraUnstructuredHint}
                    </p>

                    {/* Camera Action Controls */}
                    <div className="flex flex-wrap items-center gap-2.5">
                      {cameraState === 'active' ? (
                        <>
                          <button
                            type="button"
                            onClick={handleCaptureFrame}
                            className={`flex-1 min-w-[160px] py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition ${
                              dark
                                ? 'bg-[#08D9C0] hover:bg-[#07c8b1] text-slate-950'
                                : 'bg-[#087E73] hover:bg-[#076c63] text-white'
                            }`}
                          >
                            <Camera className="w-4 h-4" />
                            <span>{t.products.capturePhoto}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCameraState('starting');
                              setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
                            }}
                            className={`py-2.5 px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition ${
                              dark
                                ? 'bg-[#0B0F10] border-[#2A3537] text-slate-100 hover:border-slate-400'
                                : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <RefreshCw className="w-4 h-4" />
                            <span>{t.products.switchCamera}</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => nativeCameraInputRef.current?.click()}
                          className={`flex-1 min-w-[160px] py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition ${
                            dark
                              ? 'bg-[#08D9C0] hover:bg-[#07c8b1] text-slate-950'
                              : 'bg-[#087E73] hover:bg-[#076c63] text-white'
                          }`}
                        >
                          <Camera className="w-4 h-4" />
                          <span>{t.products.useNativeCamera}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className={`py-2.5 px-4 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition ${
                          dark
                            ? 'bg-[#0B0F10] border-[#2A3537] text-slate-100 hover:border-slate-400'
                            : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <Upload className="w-4 h-4" />
                        <span>{t.products.uploadPhoto}</span>
                      </button>
                    </div>

                    {/* Mobile Collapsible Template Toggle */}
                    <div className="lg:hidden">
                      <button
                        type="button"
                        onClick={() => setShowMobileTemplate((prev) => !prev)}
                        className={`w-full py-2.5 px-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition ${
                          dark
                            ? 'bg-[#0B0F10] border-[#242D2F] text-slate-200'
                            : 'bg-slate-50 border-slate-200 text-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <FileText className="w-4 h-4" />
                          {t.products.templateTitle}
                        </span>
                        {showMobileTemplate ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                      {showMobileTemplate && (
                        <div className="mt-2.5">
                          <PaperTemplateCard dark={dark} lang={lang} shopName={shop?.name} t={t} />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Desktop Paper Template Guide (Side-by-Side) */}
                  <div className="hidden lg:block lg:col-span-5">
                    <PaperTemplateCard dark={dark} lang={lang} shopName={shop?.name} t={t} />
                  </div>
                </div>
              ) : (
                /* TEXT / CSV / FILE MODE */
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className={`text-xs sm:text-sm font-semibold ${dark ? 'text-slate-200' : 'text-slate-700'}`}>
                      {t.products.textInputLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() => textFileInputRef.current?.click()}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition ${
                        dark
                          ? 'bg-[#0B0F10] border-[#2A3537] text-slate-100 hover:border-slate-400'
                          : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{t.products.uploadDataFile}</span>
                    </button>
                  </div>

                  <textarea
                    rows={8}
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder={t.products.textInputPlaceholder}
                    className={`w-full rounded-xl p-3.5 text-xs sm:text-sm font-mono border focus:outline-none focus:ring-2 focus:ring-[#08D9C0]/30 focus:border-[#08D9C0] ${
                      dark
                        ? 'bg-[#0B0F10] border-[#2A3537] text-white placeholder-slate-400'
                        : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-500'
                    }`}
                  />

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={scanning || outOfCredits || !textInput.trim()}
                      onClick={handleScanText}
                      className={`py-2.5 px-5 rounded-xl disabled:opacity-50 font-bold text-xs sm:text-sm flex items-center gap-2 transition ${
                        dark
                          ? 'bg-[#08D9C0] hover:bg-[#07c8b1] text-slate-950'
                          : 'bg-[#087E73] hover:bg-[#076c63] text-white'
                      }`}
                    >
                      {scanning ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{t.products.analyzingPaper}</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          <span>{t.products.analyzeTextBtn}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: PREVIEW & SCAN */}
          {step === 'preview' && (
            <div className="space-y-4">
              {scanError && (
                <div
                  className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs sm:text-sm ${
                    dark
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                      : 'border-amber-300 bg-amber-50 text-amber-900'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{scanError}</span>
                </div>
              )}

              <div
                className={`rounded-xl overflow-hidden border bg-slate-950 flex items-center justify-center max-h-[55vh] ${
                  dark ? 'border-[#242D2F]' : 'border-slate-200'
                }`}
              >
                {previewUrl && (
                  <img
                    src={previewUrl}
                    alt="Captured paper inventory sheet"
                    className="max-h-[55vh] w-auto object-contain"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={scanning}
                    onClick={() => {
                      setScanError('');
                      setCameraState('starting');
                      setStep('capture');
                    }}
                    className={`py-2.5 px-4 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2 transition ${
                      dark
                        ? 'bg-[#0B0F10] border-[#2A3537] text-slate-100 hover:border-slate-400'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{t.products.retakePhoto}</span>
                  </button>
                  <button
                    type="button"
                    disabled={scanning}
                    onClick={() => fileInputRef.current?.click()}
                    className={`py-2.5 px-4 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2 transition ${
                      dark
                        ? 'bg-[#0B0F10] border-[#2A3537] text-slate-100 hover:border-slate-400'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Upload className="w-4 h-4" />
                    <span>{t.products.uploadPhoto}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleScanImage}
                  disabled={scanning || outOfCredits}
                  className={`py-2.5 px-5 rounded-xl disabled:opacity-60 font-bold text-xs sm:text-sm flex items-center gap-2 transition ${
                    dark
                      ? 'bg-[#08D9C0] hover:bg-[#07c8b1] text-slate-950'
                      : 'bg-[#087E73] hover:bg-[#076c63] text-white'
                  }`}
                >
                  {scanning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t.products.analyzingPaper}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>{t.products.analyzeWithAi}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: REVIEW & EDIT DETECTED PRODUCTS */}
          {step === 'review' && (
            <div className="space-y-4">
              {(detectedStructure || documentSummary) && (
                <div
                  className={`p-3 rounded-xl border text-xs flex flex-wrap items-center gap-2 ${
                    dark
                      ? 'bg-[#0B0F10] border-[#242D2F] text-slate-200'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  {detectedStructure && (
                    <span className="font-semibold">
                      {t.products.detectedStructureLabel}{' '}
                      <span className={dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}>
                        {detectedStructure.replace(/_/g, ' ')}
                      </span>
                    </span>
                  )}
                  {documentSummary && <span>· {documentSummary}</span>}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className={`text-xs sm:text-sm ${dark ? 'text-slate-200' : 'text-slate-600'}`}>
                  {t.products.reviewHint}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleAll}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                      dark
                        ? 'bg-[#0B0F10] border-[#2A3537] text-slate-200 hover:text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {allSelected ? t.products.deselectAll : t.products.selectAll}
                  </button>
                  <button
                    type="button"
                    onClick={handleAddEmptyRow}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition ${
                      dark
                        ? 'bg-[#0B0F10] border-[#2A3537] text-slate-100 hover:border-slate-400'
                        : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.products.addEmptyRow}</span>
                  </button>
                </div>
              </div>

              {importError && (
                <div
                  className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs sm:text-sm ${
                    dark
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                      : 'border-rose-300 bg-rose-50 text-rose-900'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{importError}</span>
                </div>
              )}

              {/* Desktop Spreadsheet Table (md+) */}
              <div
                className={`hidden md:block overflow-x-auto rounded-xl border ${
                  dark ? 'border-[#242D2F]' : 'border-slate-200'
                }`}
              >
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr
                      className={`border-b text-[11px] font-semibold uppercase tracking-wider ${
                        dark
                          ? 'border-[#242D2F] bg-[#0B0F10] text-slate-300'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      <th className="py-2.5 px-3 w-8">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={handleToggleAll}
                          className="w-4 h-4 accent-[#08D9C0] rounded cursor-pointer"
                        />
                      </th>
                      <th className="py-2.5 px-2 min-w-[170px]">{t.products.templateColName}</th>
                      <th className="py-2.5 px-2 w-22">{t.products.templateColQty}</th>
                      <th className="py-2.5 px-2 w-26">{t.products.soldBy}</th>
                      <th className="py-2.5 px-2 w-26">{t.products.templateColBuy}</th>
                      <th className="py-2.5 px-2 w-26">{t.products.templateColSell}</th>
                      <th className="py-2.5 px-2 w-20">{t.products.minAlertLabel}</th>
                      <th className="py-2.5 px-2 w-28">{t.products.colActions}</th>
                      <th className="py-2.5 px-2 w-10" />
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${dark ? 'divide-[#242D2F]' : 'divide-slate-200'}`}>
                    {detectedRows.map((row) => {
                      const matched = row.matchedProduct;
                      const buyNum = Number(row.buyingPrice) || 0;
                      const sellNum = Number(row.sellingPrice) || 0;
                      const margin = sellNum - buyNum;
                      const extraTags = buildRowExtraTags(row, t);

                      return (
                        <tr
                          key={row.id}
                          className={!row.selected ? 'opacity-50' : ''}
                        >
                          <td className="py-2.5 px-3 align-top pt-4">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={(e) => updateRow(row.id, { selected: e.target.checked })}
                              className="w-4 h-4 accent-[#08D9C0] rounded cursor-pointer"
                            />
                          </td>
                          <td className="py-2.5 px-2 align-top">
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) => updateRow(row.id, { name: e.target.value })}
                              className={inputClass}
                            />
                            {(extraTags.length > 0 || matched || row.confidence < 0.78) && (
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                                {row.confidence < 0.78 && (
                                  <span className={dark ? 'text-amber-300' : 'text-amber-700'}>
                                    {t.products.confidenceReview}
                                  </span>
                                )}
                                {matched && (
                                  <span className={dark ? 'text-[#08D9C0]' : 'text-[#087E73]'}>
                                    {t.products.existingMatchBadge}: {formatUnitAmount(matched.quantity, matched.unit, lang)}
                                  </span>
                                )}
                                {extraTags.length > 0 && (
                                  <span className={dark ? 'text-slate-300' : 'text-slate-600'}>
                                    {extraTags.join(' · ')}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 align-top">
                            <input
                              type="number"
                              min="0"
                              step={discreteProductUnits.has(row.unit) ? '1' : '0.01'}
                              inputMode="decimal"
                              value={row.quantity}
                              onChange={(e) => updateRow(row.id, { quantity: e.target.value })}
                              className={inputClass}
                            />
                          </td>
                          <td className="py-2.5 px-2 align-top">
                            <select
                              value={row.unit}
                              onChange={(e) => updateRow(row.id, { unit: e.target.value })}
                              disabled={row.mode === 'restock' && Boolean(matched)}
                              className={inputClass}
                            >
                              {productUnits.map((u) => (
                                <option key={u.value} value={u.value}>
                                  {lang === 'rw' ? u.labelRw : u.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 px-2 align-top">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              inputMode="numeric"
                              value={row.buyingPrice}
                              disabled={row.mode === 'restock' && Boolean(matched)}
                              onChange={(e) => updateRow(row.id, { buyingPrice: e.target.value })}
                              placeholder="0"
                              className={inputClass}
                            />
                          </td>
                          <td className="py-2.5 px-2 align-top">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              inputMode="numeric"
                              value={row.sellingPrice}
                              disabled={row.mode === 'restock' && Boolean(matched)}
                              onChange={(e) => updateRow(row.id, { sellingPrice: e.target.value })}
                              placeholder="0"
                              className={inputClass}
                            />
                            {row.sellingPrice !== '' && (
                              <span
                                className={`block mt-1 text-[11px] font-medium ${
                                  margin < 0
                                    ? dark ? 'text-rose-300' : 'text-rose-700'
                                    : dark ? 'text-slate-300' : 'text-slate-600'
                                }`}
                              >
                                {margin >= 0 ? '+' : ''}{margin.toLocaleString()} RWF
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 align-top">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              inputMode="numeric"
                              value={row.lowStockThreshold}
                              disabled={row.mode === 'restock' && Boolean(matched)}
                              onChange={(e) => updateRow(row.id, { lowStockThreshold: e.target.value })}
                              className={inputClass}
                            />
                          </td>
                          <td className="py-2.5 px-2 align-top">
                            {matched ? (
                              <select
                                value={row.mode}
                                onChange={(e) => updateRow(row.id, { mode: e.target.value })}
                                className={inputClass}
                              >
                                <option value="restock">{t.products.actionAddStock}</option>
                                <option value="create">{t.products.actionCreateNew}</option>
                              </select>
                            ) : (
                              <span className={`inline-block py-2 text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                                {t.products.actionCreateNew}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 align-top pt-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.id)}
                              className={`p-1.5 rounded-lg transition ${
                                dark
                                  ? 'text-slate-300 hover:text-rose-300 hover:bg-rose-500/10'
                                  : 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                              }`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Review Cards (< md) */}
              <div className="md:hidden space-y-3">
                {detectedRows.map((row) => {
                  const buyNum = Number(row.buyingPrice) || 0;
                  const sellNum = Number(row.sellingPrice) || 0;
                  const margin = sellNum - buyNum;
                  const matched = row.matchedProduct;
                  const extraTags = buildRowExtraTags(row, t);

                  return (
                    <div
                      key={row.id}
                      className={`rounded-xl border p-3.5 space-y-3 transition ${
                        !row.selected ? 'opacity-55' : ''
                      } ${dark ? 'bg-[#0B0F10] border-[#242D2F]' : 'bg-slate-50 border-slate-200'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold min-w-0">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) => updateRow(row.id, { selected: e.target.checked })}
                            className="w-4 h-4 accent-[#08D9C0] rounded cursor-pointer shrink-0"
                          />
                          <span className={`truncate ${dark ? 'text-white' : 'text-slate-900'}`}>
                            {row.name || t.products.templateColName}
                          </span>
                        </label>

                        <div className="flex items-center gap-2 shrink-0">
                          {matched && (
                            <select
                              value={row.mode}
                              onChange={(e) => updateRow(row.id, { mode: e.target.value })}
                              className={`rounded-lg px-2 py-1 text-xs border font-semibold ${
                                dark
                                  ? 'bg-[#101516] border-[#2A3537] text-slate-100'
                                  : 'bg-white border-slate-300 text-slate-800'
                              }`}
                            >
                              <option value="restock">{t.products.actionAddStock}</option>
                              <option value="create">{t.products.actionCreateNew}</option>
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.id)}
                            className={`p-1.5 rounded-lg transition ${
                              dark ? 'text-slate-300 hover:text-rose-300' : 'text-slate-500 hover:text-rose-600'
                            }`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="col-span-2">
                          <label className={labelClass}>{t.products.templateColName}</label>
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) => updateRow(row.id, { name: e.target.value })}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>{t.products.templateColQty}</label>
                          <input
                            type="number"
                            min="0"
                            step={discreteProductUnits.has(row.unit) ? '1' : '0.01'}
                            inputMode="decimal"
                            value={row.quantity}
                            onChange={(e) => updateRow(row.id, { quantity: e.target.value })}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>{t.products.soldBy}</label>
                          <select
                            value={row.unit}
                            onChange={(e) => updateRow(row.id, { unit: e.target.value })}
                            disabled={row.mode === 'restock' && Boolean(matched)}
                            className={inputClass}
                          >
                            {productUnits.map((u) => (
                              <option key={u.value} value={u.value}>
                                {lang === 'rw' ? u.labelRw : u.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={labelClass}>{t.products.templateColBuy}</label>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            inputMode="numeric"
                            value={row.buyingPrice}
                            disabled={row.mode === 'restock' && Boolean(matched)}
                            onChange={(e) => updateRow(row.id, { buyingPrice: e.target.value })}
                            placeholder="0"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>{t.products.templateColSell}</label>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            inputMode="numeric"
                            value={row.sellingPrice}
                            disabled={row.mode === 'restock' && Boolean(matched)}
                            onChange={(e) => updateRow(row.id, { sellingPrice: e.target.value })}
                            placeholder="0"
                            className={inputClass}
                          />
                        </div>
                        <div className="col-span-2">
                          <label className={labelClass}>{t.products.minAlertLabel}</label>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            inputMode="numeric"
                            value={row.lowStockThreshold}
                            disabled={row.mode === 'restock' && Boolean(matched)}
                            onChange={(e) => updateRow(row.id, { lowStockThreshold: e.target.value })}
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className={dark ? 'text-slate-300' : 'text-slate-600'}>
                          {matched
                            ? `${t.products.existingMatchBadge}: ${formatUnitAmount(matched.quantity, matched.unit, lang)}`
                            : extraTags.join(' · ') || row.rawLine || ''}
                        </span>
                        {row.sellingPrice !== '' && (
                          <span
                            className={`font-semibold ${
                              margin < 0
                                ? dark ? 'text-rose-300' : 'text-rose-700'
                                : dark ? 'text-[#08D9C0]' : 'text-[#087E73]'
                            }`}
                          >
                            {t.products.marginLabel}: {margin >= 0 ? '+' : ''}RWF {margin.toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {step === 'review' && (
          <div
            className={`px-4 sm:px-6 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 ${
              dark ? 'border-[#242D2F] bg-[#0B0F10]' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <button
              type="button"
              disabled={importing}
              onClick={() => {
                setImportError('');
                setCameraState('starting');
                setStep('capture');
              }}
              className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2 transition ${
                dark
                  ? 'bg-[#101516] border-[#2A3537] text-slate-200 hover:text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Camera className="w-4 h-4" />
              <span>{t.products.retakePhoto}</span>
            </button>

            <button
              type="button"
              disabled={importing || selectedRows.length === 0}
              onClick={handleImportSelected}
              className={`px-5 py-2.5 rounded-xl disabled:opacity-50 font-bold text-xs sm:text-sm flex items-center gap-2 transition ${
                dark
                  ? 'bg-[#08D9C0] hover:bg-[#07c8b1] text-slate-950'
                  : 'bg-[#087E73] hover:bg-[#076c63] text-white'
              }`}
            >
              {importing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.products.importingProgress}</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>{t.products.importSelectedBtn(selectedRows.length)}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
