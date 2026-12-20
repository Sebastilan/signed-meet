/* Modified for the signed-link meeting edition. */
'use client';

export default function Page() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: '#0f1115',
        color: '#e8eaed',
        fontFamily: '-apple-system, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
      }}
    >
      <div style={{ maxWidth: '420px', textAlign: 'center' }}>
        <div style={{ fontSize: '40px', marginBottom: '16px' }}>🎥</div>
        <h1 style={{ fontSize: '20px', fontWeight: 600, margin: '0 0 12px' }}>这里不能自己建房</h1>
        <p style={{ fontSize: '15px', lineHeight: 1.7, color: '#a8adb8', margin: '0 0 8px' }}>
          会议链接由会议发起人签发,带进场凭证,过了时段自动作废。
        </p>
        <p style={{ fontSize: '15px', lineHeight: 1.7, color: '#a8adb8', margin: 0 }}>
          请向发起人索取邀请链接，直接打开链接入会。
        </p>
      </div>
    </main>
  );
}
