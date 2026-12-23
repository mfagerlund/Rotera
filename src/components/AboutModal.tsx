import React from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTimes } from '@fortawesome/free-solid-svg-icons'
import aboutContent from '../docs/about.md?raw'

interface AboutModalProps {
  isVisible: boolean
  onClose: () => void
}

/** Kept outside the component: new functions on every render would load all pictures again */
const MARKDOWN_COMPONENTS: Components = {
  img: ({ src, alt }) => (
    <img src={`${import.meta.env.BASE_URL}${src}`} alt={alt} loading="lazy" />
  ),
  table: ({ children }) => (
    <table className="about-modal__table">{children}</table>
  ),
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  )
}

export const AboutModal: React.FC<AboutModalProps> = ({ isVisible, onClose }) => {
  if (!isVisible) return null

  return (
    <div className="about-modal__overlay" onClick={onClose}>
      <div className="about-modal" onClick={e => e.stopPropagation()}>
        <button className="about-modal__close" onClick={onClose}>
          <FontAwesomeIcon icon={faTimes} />
        </button>
        <div className="about-modal__content">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={MARKDOWN_COMPONENTS}
          >
            {aboutContent}
          </ReactMarkdown>
        </div>
      </div>
    </div>
  )
}
