package uz.jarvis.os;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.graphics.drawable.Drawable;
import android.view.MotionEvent;
import android.view.View;

import java.util.ArrayList;
import java.util.List;

/** The living core: a pulsing orb with favourite apps circling it. */
final class OrbitView extends View {
    interface Listener {
        void onCore();
        void onSatellite(int index);
    }

    private static final int ACCENT = Color.WHITE;
    private static final long TURN_MS = 90_000;

    private final Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint glow = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final List<Drawable> satellites = new ArrayList<>();
    private final Listener listener;
    private final Drawable logo;
    private float cx, cy, core, orbit, size;

    OrbitView(Context context, Listener listener) {
        super(context);
        this.listener = listener;
        logo = context.getDrawable(R.drawable.logo);
        ring.setStyle(Paint.Style.STROKE);
        ring.setColor(ACCENT);
        setContentDescription("Registan yadrosi: gapirish uchun bosing");
    }

    void setSatellites(List<Drawable> icons) {
        satellites.clear();
        satellites.addAll(icons);
        invalidate();
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        cx = w / 2f;
        cy = h / 2f;
        float half = Math.min(w, h) / 2f;
        core = half * 0.3f;
        orbit = half * 0.76f;
        size = half * 0.3f;
        glow.setShader(new RadialGradient(cx, cy, Math.max(1, core * 1.6f),
                new int[] {0x66FFFFFF, 0x33FFFFFF, Color.TRANSPARENT},
                new float[] {0f, 0.7f, 1f}, Shader.TileMode.CLAMP));
    }

    private double angle(int index) {
        double turn = (System.currentTimeMillis() % TURN_MS) / (double) TURN_MS;
        return 2 * Math.PI * (turn + index / (double) satellites.size());
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float pulse = (float) Math.sin(System.currentTimeMillis() / 600.0);
        ring.setStrokeWidth(2);
        ring.setAlpha(60);
        canvas.drawCircle(cx, cy, orbit, ring);
        ring.setStrokeWidth(5);
        ring.setAlpha(150);
        canvas.drawCircle(cx, cy, core * (1.45f + 0.08f * pulse), ring);

        canvas.save();
        float scale = 1f + 0.06f * pulse;
        canvas.scale(scale, scale, cx, cy);
        canvas.drawCircle(cx, cy, core * 1.6f, glow);
        int half = Math.round(core * 1.25f);
        logo.setBounds(Math.round(cx) - half, Math.round(cy) - half, Math.round(cx) + half, Math.round(cy) + half);
        logo.draw(canvas);
        canvas.restore();

        for (int i = 0; i < satellites.size(); i++) {
            int x = Math.round(cx + orbit * (float) Math.cos(angle(i)) - size / 2);
            int y = Math.round(cy + orbit * (float) Math.sin(angle(i)) - size / 2);
            Drawable icon = satellites.get(i);
            icon.setBounds(x, y, x + Math.round(size), y + Math.round(size));
            icon.draw(canvas);
        }
        postInvalidateOnAnimation();
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        if (event.getAction() != MotionEvent.ACTION_UP) return true;
        for (int i = 0; i < satellites.size(); i++) {
            double x = cx + orbit * Math.cos(angle(i));
            double y = cy + orbit * Math.sin(angle(i));
            if (Math.hypot(event.getX() - x, event.getY() - y) < size * 0.7) {
                listener.onSatellite(i);
                return true;
            }
        }
        if (Math.hypot(event.getX() - cx, event.getY() - cy) < core * 1.6f) performClick();
        return true;
    }

    @Override
    public boolean performClick() {
        super.performClick();
        listener.onCore();
        return true;
    }
}
