// src/components/common/PageTitle.tsx

import React from 'react'
import './PageTitle.css'

interface PageTitleProps {
    title: string
    children?: React.ReactNode
}

const PageTitle: React.FC<PageTitleProps> = ({ title, children }) => {
    return (
        <div className="page-title-container">
            <h1 className="page-title">{title}</h1>
            {children && <div className="page-title-sub">{children}</div>}
        </div>
    )
}

export default PageTitle
