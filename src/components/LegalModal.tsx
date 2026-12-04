import { useEffect } from 'react'
import { Icon } from './Icon'
import { LEGAL_DOCS, type LegalDocId } from '../data/legal'

interface LegalModalProps {
  docId: LegalDocId | null
  onClose: () => void
  onSelectDoc: (id: LegalDocId) => void
}

const DOC_TABS: { id: LegalDocId; label: string }[] = [
  { id: 'dieu-khoan', label: 'Điều khoản' },
  { id: 'bao-mat', label: 'Bảo mật' },
  { id: 'giao-hang', label: 'Giao hàng & Đổi trả' },
]

export function LegalModal({ docId, onClose, onSelectDoc }: LegalModalProps) {
  useEffect(() => {
    if (!docId) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [docId, onClose])

  if (!docId) return null
  const doc = LEGAL_DOCS[docId]

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog legal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <p className="modal-eyebrow">ÉN Floral Studio · {doc.updatedAt}</p>
            <h2 id="legal-modal-title" className="modal-title">
              {doc.title}
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="legal-tab-strip" role="tablist">
          {DOC_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={docId === t.id}
              className={`legal-tab-btn${docId === t.id ? ' is-active' : ''}`}
              onClick={() => onSelectDoc(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="legal-body">
          <p className="legal-intro">{doc.intro}</p>
          <div className="legal-sections">
            {doc.sections.map((sec) => (
              <section key={sec.heading} className="legal-sec">
                <h3>{sec.heading}</h3>
                <p>{sec.body}</p>
              </section>
            ))}
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={onClose}>
            <span>Đã hiểu</span>
          </button>
        </div>
      </div>
    </div>
  )
}
