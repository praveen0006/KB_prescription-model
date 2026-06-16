import cv2
import sys
import os

def main():
    if len(sys.argv) < 3:
        print("Usage: opencv_enhancer.py <input_path> <output_path>")
        sys.exit(1)
        
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    
    if not os.path.exists(input_path):
        print(f"Input file not found: {input_path}")
        sys.exit(1)
        
    # Read grayscale image
    img = cv2.imread(input_path, cv2.IMREAD_GRAYSCALE)
    if img is None:
        print("Failed to read image")
        sys.exit(1)
        
    # Denoise using median blur
    img_denoised = cv2.medianBlur(img, 3)
    
    # Adaptive Gaussian Thresholding to remove shadows & binarize
    img_binary = cv2.adaptiveThreshold(
        img_denoised,
        255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY,
        15,  # Block size
        11   # Constant C subtracted from mean
    )
    
    # Save output
    cv2.imwrite(output_path, img_binary)
    print("Success")

if __name__ == "__main__":
    main()
