package uz.jarvis.os;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.view.View;

/** Soft drifting light behind the home screen: simple, but never quite still. */
final class Aurora extends View {
    // Three different hues, like a real aurora, each fading to nothing.
    private static final int[] ORANGE = {0x4DEE5A24, 0x2ED9461A, 0x00000000};
    private static final int[] TEAL = {0x402E9E6B, 0x241F7350, 0x00000000};
    private static final int[] VIOLET = {0x3A8A5CF0, 0x205E3BB0, 0x00000000};
    private final Paint base = new Paint();
    private final Paint blob = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final long start = System.currentTimeMillis();

    Aurora(Context context) {
        super(context);
        setLayerType(LAYER_TYPE_HARDWARE, null);
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        // A dark, muted base: the brand orange shows only as a faint warmth, not a wall of colour.
        base.setShader(new LinearGradient(0, 0, w * 0.5f, h,
                Color.parseColor("#2A1C16"), Color.parseColor("#1A1210"), Shader.TileMode.CLAMP));
    }

    @Override
    protected void onDraw(Canvas canvas) {
        int w = getWidth(), h = getHeight();
        canvas.drawRect(0, 0, w, h, base);

        double t = (System.currentTimeMillis() - start) / 1000.0;
        drift(canvas, w, h, t, 0.00, 0.62, 0.30, 0.55, ORANGE);
        drift(canvas, w, h, t, 0.33, 0.18, 0.68, 0.48, TEAL);
        drift(canvas, w, h, t, 0.66, 0.80, 0.82, 0.42, VIOLET);

        postInvalidateOnAnimation();
    }

    /** One soft blob of one colour, slowly orbiting a point unique to it. */
    private void drift(Canvas canvas, int w, int h, double t, double phase, double ox, double oy, double scale,
            int[] colors) {
        double angle = (t * 0.08 + phase) * 2 * Math.PI;
        float cx = (float) (ox * w + Math.cos(angle) * w * 0.12);
        float cy = (float) (oy * h + Math.sin(angle) * h * 0.10);
        float radius = (float) (Math.min(w, h) * scale);
        blob.setShader(new RadialGradient(cx, cy, Math.max(1, radius), colors, new float[] {0f, 0.55f, 1f},
                Shader.TileMode.CLAMP));
        canvas.drawCircle(cx, cy, radius, blob);
    }
}
