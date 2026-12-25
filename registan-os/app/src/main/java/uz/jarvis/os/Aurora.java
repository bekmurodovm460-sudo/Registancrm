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
    private static final int[] BLOB = {0x33FFFFFF, 0x661A0A00, 0x00000000};
    private final Paint base = new Paint();
    private final Paint blob = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final long start = System.currentTimeMillis();

    Aurora(Context context) {
        super(context);
        setLayerType(LAYER_TYPE_HARDWARE, null);
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        base.setShader(new LinearGradient(0, 0, w * 0.4f, h,
                Color.parseColor("#FF8A52"), Color.parseColor("#D9461A"), Shader.TileMode.CLAMP));
    }

    @Override
    protected void onDraw(Canvas canvas) {
        int w = getWidth(), h = getHeight();
        canvas.drawRect(0, 0, w, h, base);

        double t = (System.currentTimeMillis() - start) / 1000.0;
        drift(canvas, w, h, t, 0.00, 0.62, 0.30, 0.55);
        drift(canvas, w, h, t, 0.33, 0.18, 0.68, 0.48);
        drift(canvas, w, h, t, 0.66, 0.80, 0.82, 0.42);

        postInvalidateOnAnimation();
    }

    /** One soft blob, slowly orbiting a point unique to it. */
    private void drift(Canvas canvas, int w, int h, double t, double phase, double ox, double oy, double scale) {
        double angle = (t * 0.08 + phase) * 2 * Math.PI;
        float cx = (float) (ox * w + Math.cos(angle) * w * 0.12);
        float cy = (float) (oy * h + Math.sin(angle) * h * 0.10);
        float radius = (float) (Math.min(w, h) * scale);
        blob.setShader(new RadialGradient(cx, cy, Math.max(1, radius), BLOB, new float[] {0f, 0.55f, 1f},
                Shader.TileMode.CLAMP));
        canvas.drawCircle(cx, cy, radius, blob);
    }
}
