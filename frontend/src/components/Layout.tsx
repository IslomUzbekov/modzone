import { ReactNode } from "react";

interface LayoutProps {
    children: ReactNode;
}

const Layout = ({ children }: LayoutProps) => {
    return (
        <div>
            <header>
                <h1>Мой магазин</h1>
            </header>
            <main>{children}</main>
            <footer>
                <p>© 2025 Все права защищены</p>
            </footer>
        </div>
    );
};

export default Layout;
