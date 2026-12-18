import { NextRequest, NextResponse } from 'next/server';
import { orderStore } from '@/lib/store/order-store';
import { CustomerAccount } from '@/types';
import {
  getAdminSession,
  getCustomerSession,
  requireAdminSession,
  setCustomerSessionCookie,
  clearCustomerSessionCookie,
  hashPassword,
  verifyPassword,
  checkRateLimit,
} from '@/lib/auth/server-session';

function stripCustomerPassword(c: CustomerAccount) {
  const { password: _password, ...safe } = c;
  return safe;
}

export async function GET(req: NextRequest) {
  try {
    const adminSession = await getAdminSession(req);
    const customerSession = await getCustomerSession(req);
    if (!adminSession && !customerSession) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || undefined;
    const phone = searchParams.get('phone') || undefined;

    if (!adminSession && customerSession) {
      const targetPhone = phone ? phone.replace(/\D/g, '').slice(-10) : customerSession.phone;
      if (targetPhone !== customerSession.phone) {
        return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }
      const customer = await orderStore.getCustomerByPhoneAsync(customerSession.phone);
      if (!customer) {
        return NextResponse.json({ success: false, error: 'Customer not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, customer: stripCustomerPassword(customer) });
    }

    if (phone) {
      const cleanPhone = phone.replace(/\D/g, '').slice(-10);
      const customer = await orderStore.getCustomerByPhoneAsync(cleanPhone);
      if (!customer) {
        return NextResponse.json({ success: false, error: 'Customer not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, customer: stripCustomerPassword(customer) });
    }

    const customers = await orderStore.getCustomersAsync(search);
    return NextResponse.json({
      success: true,
      customers: customers.map(stripCustomerPassword),
      total: customers.length,
    });
  } catch (error: any) {
    console.error('Failed to get customers:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, phone, newPassword, name, email, password, address, area, pincode, customerData } = body;

    if (action === 'LOGOUT') {
      const res = NextResponse.json({ success: true });
      clearCustomerSessionCookie(res);
      return res;
    }

    // 1. Password Reset by Admin
    if (action === 'RESET_PASSWORD') {
      const auth = await requireAdminSession(req);
      if ('errorResponse' in auth) return auth.errorResponse;
      const targetPhone = phone || customerData?.phone;
      const targetPassword = newPassword || customerData?.newPassword;

      if (!targetPhone || !targetPassword) {
        return NextResponse.json(
          { success: false, error: 'phone and newPassword are required' },
          { status: 400 }
        );
      }

      const cleanPhone = targetPhone.replace(/\D/g, '').slice(-10);
      if (cleanPhone.length < 10) {
        return NextResponse.json(
          { success: false, error: 'Please enter a valid 10-digit mobile number' },
          { status: 400 }
        );
      }

      if (targetPassword.trim().length < 4) {
        return NextResponse.json(
          { success: false, error: 'Password must be at least 4 characters long' },
          { status: 400 }
        );
      }

      const cleanPass = targetPassword.trim();
      const existing = await orderStore.getCustomerByPhoneAsync(cleanPhone);
      const customerName = existing?.name || 'Valued Customer';

      const updated = await orderStore.updateCustomerPasswordAsync(cleanPhone, hashPassword(cleanPass));
      if (!updated) {
        return NextResponse.json(
          { success: false, error: 'Failed to update customer password in database' },
          { status: 500 }
        );
      }

      const shareText = `🥐 *Puffs 'n' Rolls - Customer Account Details*\n` +
        `━━━━━━━━━━━━━━━━━━━━━\n` +
        `👤 *Name:* ${customerName}\n` +
        `📱 *Login Mobile:* ${cleanPhone}\n` +
        `🔑 *Password:* ${cleanPass}\n` +
        `🌐 *Login Link:* https://shop.puffsnrolls.com/login\n` +
        `━━━━━━━━━━━━━━━━━━━━━\n` +
        `_Log in to view saved addresses and track live orders fresh from the oven!_`;

      const whatsappUrl = `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(shareText)}`;

      return NextResponse.json({
        success: true,
        message: `Password updated successfully for ${customerName} (${cleanPhone})`,
        loginInfo: {
          portalUrl: 'https://shop.puffsnrolls.com/login',
          phone: cleanPhone,
          name: customerName,
          password: cleanPass,
          shareText,
          whatsappUrl,
        },
      });
    }

    // 2. Customer Login Verification
    if (action === 'VERIFY_LOGIN') {
      const limited = checkRateLimit(req, 'customer-login', 10, 60_000);
      if (limited) return limited;

      const cleanPhone = (phone || '').replace(/\D/g, '').slice(-10);
      const cleanPass = (password || '').trim();

      if (cleanPhone.length < 10) {
        return NextResponse.json(
          { success: false, error: 'Please enter a valid 10-digit mobile number' },
          { status: 400 }
        );
      }
      if (!cleanPass) {
        return NextResponse.json(
          { success: false, error: 'Please enter your account password' },
          { status: 400 }
        );
      }

      const customer = await orderStore.getCustomerByPhoneAsync(cleanPhone);
      if (!customer) {
        return NextResponse.json(
          { success: false, error: 'No account found with this phone number. Please click Register to create one.' },
          { status: 404 }
        );
      }

      if (!verifyPassword(cleanPass, customer.password)) {
        return NextResponse.json(
          { success: false, error: 'Incorrect password. Please verify and try again.' },
          { status: 401 }
        );
      }

      if (customer.password && !customer.password.startsWith('scrypt$')) {
        orderStore.updateCustomerPasswordAsync(cleanPhone, hashPassword(cleanPass)).catch(() => {});
      }

      const customerUser = {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        role: 'CUSTOMER' as const,
        savedAddresses: customer.savedAddresses || [],
      };
      const res = NextResponse.json({ success: true, customer: customerUser });
      setCustomerSessionCookie(res, { id: customer.id, phone: customer.phone, name: customer.name, role: 'CUSTOMER' });
      return res;
    }

    // 3. Create or Register Customer
    if (action === 'CREATE' || action === 'REGISTER') {
      const cleanName = (name || customerData?.name || '').trim();
      const rawPhone = phone || customerData?.phone || '';
      const cleanPhone = rawPhone.replace(/\D/g, '').slice(-10);
      const assignedPassword = (password || customerData?.password || 'pnr@customer123').trim();
      const custEmail = (email || customerData?.email || '').trim() || undefined;

      if (!cleanName) {
        return NextResponse.json(
          { success: false, error: 'Customer name is required' },
          { status: 400 }
        );
      }
      if (cleanPhone.length < 10) {
        return NextResponse.json(
          { success: false, error: 'Please enter a valid 10-digit mobile number' },
          { status: 400 }
        );
      }

      const defaultAddr = address || customerData?.address || 'College Road, Nashik';
      const defaultArea = area || customerData?.area || 'College Road';
      const defaultPin = pincode || customerData?.pincode || '422005';

      const savedAddresses = [
        {
          id: `addr-${Date.now()}`,
          label: 'Primary Delivery',
          address: defaultAddr,
          area: defaultArea,
          pincode: defaultPin,
        },
      ];

      const newCustomer = await orderStore.createCustomerAsync({
        name: cleanName,
        phone: cleanPhone,
        email: custEmail,
        password: hashPassword(assignedPassword),
        savedAddresses,
      });

      const shareText = `🥐 *Welcome to Puffs 'n' Rolls!*\n` +
        `━━━━━━━━━━━━━━━━━━━━━\n` +
        `👤 *Name:* ${cleanName}\n` +
        `📱 *Login Mobile:* ${cleanPhone}\n` +
        `🔑 *Password:* ${assignedPassword}\n` +
        `🌐 *Portal:* https://shop.puffsnrolls.com/login\n` +
        `━━━━━━━━━━━━━━━━━━━━━\n` +
        `_Order your favorite fresh bakery treats anytime!_`;

      const whatsappUrl = `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(shareText)}`;

      const res = NextResponse.json({
        success: true,
        customer: stripCustomerPassword(newCustomer),
        message: `Customer ${cleanName} created and saved to database`,
        loginInfo: {
          portalUrl: 'https://shop.puffsnrolls.com/login',
          phone: cleanPhone,
          name: cleanName,
          password: assignedPassword,
          shareText,
          whatsappUrl,
        },
      });
      setCustomerSessionCookie(res, { id: newCustomer.id, phone: newCustomer.phone, name: newCustomer.name, role: 'CUSTOMER' });
      return res;
    }

    // 4. Delete Customer
    if (action === 'DELETE') {
      const auth = await requireAdminSession(req);
      if ('errorResponse' in auth) return auth.errorResponse;
      const targetPhone = phone || customerData?.phone;
      if (!targetPhone) {
        return NextResponse.json(
          { success: false, error: 'phone is required' },
          { status: 400 }
        );
      }

      const cleanPhone = targetPhone.replace(/\D/g, '').slice(-10);
      const deleted = await orderStore.deleteCustomerAsync(cleanPhone);
      return NextResponse.json({
        success: deleted,
        message: deleted ? `Customer account deleted` : 'Customer not found',
      });
    }

    return NextResponse.json(
      { success: false, error: `Invalid action: ${action}` },
      { status: 400 }
    );
  } catch (error: any) {
    console.error('Customer API error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
