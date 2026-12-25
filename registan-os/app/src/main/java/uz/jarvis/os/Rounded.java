package uz.jarvis.os;

import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;

/** Clips another app's icon to a rounded square. */
final class Rounded extends Drawable {
    private final Drawable icon;

    Rounded(Drawable icon) {
        this.icon = icon;
    }

    @Override
    public void draw(Canvas canvas) {
        Rect bounds = getBounds();
        Path clip = new Path();
        float radius = bounds.width() * 0.23f;
        clip.addRoundRect(new RectF(bounds), radius, radius, Path.Direction.CW);
        canvas.save();
        canvas.clipPath(clip);
        icon.setBounds(bounds);
        icon.draw(canvas);
        canvas.restore();
    }

    @Override public void setAlpha(int alpha) { icon.setAlpha(alpha); }
    @Override public void setColorFilter(ColorFilter filter) { icon.setColorFilter(filter); }
    @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
}
