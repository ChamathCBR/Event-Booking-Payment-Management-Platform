import React from 'react';
import { SidebarWrapper } from './SidebarWrapper';
import { BookingModal } from './BookingModal';

interface MainLayoutProps {
    children: React.ReactNode;
    isConfirmedBookingView: boolean;
    isPublicState: boolean;
}

export const MainLayout: React.FC<MainLayoutProps> = ({ 
    children, 
    isConfirmedBookingView, 
    isPublicState 
}) => {
    return (
        <>
            {isConfirmedBookingView ? (
                <SidebarWrapper>
                    {children}
                </SidebarWrapper>
            ) : (
                children
            )}

            {!isPublicState && <BookingModal />}
        </>
    );
};
