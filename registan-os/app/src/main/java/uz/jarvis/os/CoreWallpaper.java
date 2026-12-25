package uz.jarvis.os;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.wallpaper.WallpaperService;
import android.view.SurfaceHolder;

/** Live wallpaper: the Registan logo with rotating arcs. */
public class CoreWallpaper extends WallpaperService {
    @Override
    public Engine onCreateEngine() {
        return new CoreEngine();
    }

    private final class CoreEngine extends Engine {
        private final Handler handler = new Handler(Looper.getMainLooper());
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Runnable frame = this::draw;
        private boolean visible;
        private final Drawable logo = getDrawable(R.drawable.logo);

        @Override
        public void onVisibilityChanged(boolean isVisible) {
            visible = isVisible;
            handler.removeCallbacks(frame);
            if (visible) draw();
        }

        @Override
        public void onSurfaceDestroyed(SurfaceHolder holder) {
            visible = false;
            handler.removeCallbacks(frame);
        }

        private void draw() {
            SurfaceHolder holder = getSurfaceHolder();
            Canvas canvas = holder.lockCanvas();
            if (canvas != null) {
                try {
                    paintCore(canvas);
                } finally {
                    holder.unlockCanvasAndPost(canvas);
                }
            }
            handler.removeCallbacks(frame);
            if (visible) handler.postDelayed(frame, 40);
        }

        private void paintCore(Canvas canvas) {
            long time = SystemClock.uptimeMillis();
            float cx = canvas.getWidth() / 2f;
            float cy = canvas.getHeight() / 2f;
            float unit = canvas.getWidth() / 10f;
            canvas.drawColor(Color.parseColor("#EE5A24"));
            paint.setColor(Color.WHITE);

            int half = Math.round(unit * (1.5f + 0.08f * (float) Math.sin(time / 600.0)));
            logo.setBounds((int) cx - half, (int) cy - half, (int) cx + half, (int) cy + half);
            logo.draw(canvas);

            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(unit / 12);
            for (int i = 1; i <= 3; i++) {
                float radius = unit * (1.2f + i * 0.8f);
                float start = (time / (20f * i) * (i % 2 == 0 ? -1 : 1)) % 360;
                RectF box = new RectF(cx - radius, cy - radius, cx + radius, cy + radius);
                paint.setAlpha(200 - i * 45);
                canvas.drawArc(box, start, 110, false, paint);
                canvas.drawArc(box, start + 180, 70, false, paint);
            }
        }
    }
}
