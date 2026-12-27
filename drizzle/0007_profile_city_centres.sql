-- Frozen location contract: migrate existing profiles off the old restaurant-average pseudo-centres.
UPDATE profiles SET
  lat = CASE city
    WHEN 'Bengaluru' THEN 12.9680 WHEN 'Mumbai' THEN 19.0590
    WHEN 'Delhi' THEN 28.6225 WHEN 'Hyderabad' THEN 17.3892
    WHEN 'Pune' THEN 18.5116 WHEN 'Chennai' THEN 13.0689
  END,
  lng = CASE city
    WHEN 'Bengaluru' THEN 77.5871 WHEN 'Mumbai' THEN 72.8782
    WHEN 'Delhi' THEN 77.2146 WHEN 'Hyderabad' THEN 78.4804
    WHEN 'Pune' THEN 73.8745 WHEN 'Chennai' THEN 80.2747
  END
WHERE city IN ('Bengaluru','Mumbai','Delhi','Hyderabad','Pune','Chennai');
